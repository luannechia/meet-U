require('dotenv').config();

const express = require('express');
const cors = require('cors');
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { Pool } = require('pg');

// creating the raw connection pool using the .env string
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// supabase's pooled connections get silently dropped after sitting idle for a
// while; without this listener, node's default behaviour on an unhandled
// 'error' event from the pool is to crash the whole process instead of just
// failing whichever request was using that connection
pool.on('error', (err) => {
  console.error('Unexpected error on idle Postgres client:', err.message);
});

// wrap it inside Prisma's official driver adapter
const adapter = new PrismaPg(pool);

// pass the adapter straight into prisma client constructor
const prisma = new PrismaClient({ adapter });

const { score } = require('./matching');
const requireAuth = require('./authMiddleware');
const { VALID_TAGS, DEFAULT_TAG } = require('./eventTags');
const { REWARDS } = require('./rewards');

const app = express();

app.use(cors());
app.use(express.json());

// every /api/pins* route requires a valid Supabase session; req.user.id is the
// server-verified identity of the caller (never trust a userId from the client)
app.use('/api/pins', requireAuth);
app.use('/api/rewards', requireAuth);
app.use('/api/profile', requireAuth);
app.use('/api/match', requireAuth);
app.use('/api/posts', requireAuth);

// how long a pin stays alive after its scheduled eventTime before it's treated
// as expired and hidden from GET /api/pins (rows are kept, not deleted, since a
// future post/profile feature may still want to reference an expired event)
const EVENT_LIFESPAN_HOURS = 3;

// a single user can only host this many non-expired events at once, this keeps
// the map from being flooded with pins from a small number of overactive
// hosts at the expense of actual variety
const MAX_HOSTED_EVENTS = 2;

// shapes a pin for a specific viewer: hides description/eventTime/expiresAt for
// private events the viewer hasn't been admitted to (expiresAt is derived from
// eventTime, so it has to be hidden too or it gives away the hidden eventTime),
// and only exposes the raw attendees/pendingRequests lists to the host
// (everyone else gets counts/flags)
function serializeEvent(event, viewerId) {
  const isHost = viewerId != null && event.userId === viewerId;
  const hasJoined = viewerId != null && event.attendees.includes(viewerId);
  const hasPending = viewerId != null && event.pendingRequests.includes(viewerId);
  const hasCheckedIn = viewerId != null && event.checkedInAttendees.includes(viewerId);
  const isRestricted = event.isPrivate && !isHost && !hasJoined;

  const serialized = {
    id: event.id,
    title: event.title,
    latitude: event.latitude,
    longitude: event.longitude,
    userId: event.userId,
    isPrivate: event.isPrivate,
    maxPax: event.maxPax,
    tag: event.tag,
    createdAt: event.createdAt,
    attendeeCount: event.attendees.length,
    spotsLeft: event.maxPax - event.attendees.length,
    isHost,
    hasJoined,
    hasPending,
    hasCheckedIn,
    isRestricted,
    description: isRestricted ? null : event.description,
    eventTime: isRestricted ? null : event.eventTime,
    expiresAt: isRestricted ? null : event.expiresAt,
  };

  if (isHost) {
    serialized.attendees = event.attendees;
    serialized.pendingRequests = event.pendingRequests;
    serialized.checkedInAttendees = event.checkedInAttendees;
  }

  return serialized;
}

// GET: fetch all non-expired pins, redacted per viewer (the caller's verified
// session, not a client-supplied field)
app.get('/api/pins', async (req, res) => {
  const viewerId = req.user.id;
  try {
    // pins with no expiresAt (legacy rows from before this column existed)
    // are treated as never-expiring rather than guessed at
    const events = await prisma.event.findMany({
      where: { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    });
    res.json(events.map(event => serializeEvent(event, viewerId)));
  } catch (error) {
    console.error("Database query error:", error);
    res.status(500).json({ error: "Failed to fetch pins from database" });
  }
});

// POST: save a new pin to the database
app.post('/api/pins', async (req, res) => {
  const userId = req.user.id;
  const { title, latitude, longitude, description, maxPax, isPrivate, eventTime, tag } = req.body;

  // typeof checks rather than falsy checks, since a pin at exactly 0 latitude
  // or longitude is a real, valid location and would otherwise get rejected
  if (!title || typeof latitude !== 'number' || typeof longitude !== 'number') {
    return res.status(400).json({ error: "Missing required fields: title, latitude, longitude" });
  }

  // enforce the per-host active-event cap before doing anything else
  try {
    const activeHostedCount = await prisma.event.count({
      where: {
        userId,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    });
    if (activeHostedCount >= MAX_HOSTED_EVENTS) {
      return res.status(400).json({
        error: `You can only host ${MAX_HOSTED_EVENTS} events at a time. Wait for one to end or delete one to create another.`,
      });
    }
  } catch (error) {
    console.error("Failed to check hosted event count:", error);
    return res.status(500).json({ error: "Failed to verify hosting limit" });
  }

  const resolvedTag = VALID_TAGS.includes(tag) ? tag : DEFAULT_TAG;
  const resolvedEventTime = eventTime ? new Date(eventTime) : null;
  const expiresAt = resolvedEventTime
    ? new Date(resolvedEventTime.getTime() + EVENT_LIFESPAN_HOURS * 60 * 60 * 1000)
    : null;

  try {
    const newEvent = await prisma.event.create({
      data: {
        title, latitude, longitude, userId,
        description: description || null,
        maxPax: parseInt(maxPax) || 1,
        isPrivate: isPrivate || false,
        tag: resolvedTag,
        attendees: [userId],
        pendingRequests: [],
        eventTime: resolvedEventTime,
        expiresAt,
      },
    });
    res.status(201).json(serializeEvent(newEvent, userId));
  } catch (error) {
    console.error("Failed to create pin:", error);
    res.status(500).json({ error: "Failed to save pin to database" });
  }
});

// join: join a public event or request to join a private one
app.post('/api/pins/:id/join', async (req, res) => {
  const pinId = parseInt(req.params.id);
  const userId = req.user.id;

  try {
    const event = await prisma.event.findUnique({ where: { id: pinId } });
    if (!event) return res.status(404).json({ error: "Pin not found" });

    if (event.attendees.includes(userId))
      return res.status(400).json({ error: "Already joined" });
    if (event.pendingRequests.includes(userId))
      return res.status(400).json({ error: "Already requested" });
    if (event.attendees.length >= event.maxPax)
      return res.status(400).json({ error: "Event is full" });

    if (event.isPrivate) {
      const updated = await prisma.event.update({
        where: { id: pinId },
        data: { pendingRequests: { push: userId } },
      });
      return res.json({ status: 'pending', event: serializeEvent(updated, userId) });
    } else {
      const updated = await prisma.event.update({
        where: { id: pinId },
        data: { attendees: { push: userId } },
      });
      return res.json({ status: 'joined', event: serializeEvent(updated, userId) });
    }
  } catch (error) {
    console.error("Failed to join pin:", error);
    res.status(500).json({ error: "Failed to join event" });
  }
});

// points awarded for a single successful check-in, flat for now, both the
// attendee and the host get the same amount
const CHECKIN_POINTS = 100;

// get-or-create the host's check-in code for this event: calling it again
// just returns the existing code instead of generating a new one, so it
// doesn't invalidate anything an attendee is already mid-typing
app.post('/api/pins/:id/checkin-code', async (req, res) => {
  const pinId = parseInt(req.params.id);
  const hostId = req.user.id;

  try {
    const event = await prisma.event.findUnique({ where: { id: pinId } });
    if (!event) return res.status(404).json({ error: "Pin not found" });
    if (event.userId !== hostId) return res.status(403).json({ error: "Only the host can generate a check-in code" });

    if (event.checkInCode) {
      return res.json({ code: event.checkInCode });
    }

    // 6-digit numeric code, easy to read aloud and type on a phone keyboard
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    await prisma.event.update({ where: { id: pinId }, data: { checkInCode: code } });
    res.json({ code });
  } catch (error) {
    console.error("Failed to get/create check-in code:", error);
    res.status(500).json({ error: "Failed to get check-in code" });
  }
});

// attendee redeems the host's code: awards the attendee points, and awards
// the host points too the first time anyone successfully checks in (proof
// the session actually happened, not just that a code was generated)
app.post('/api/pins/:id/checkin', async (req, res) => {
  const pinId = parseInt(req.params.id);
  const userId = req.user.id;
  const { code } = req.body;

  if (!code) return res.status(400).json({ error: "Missing code" });

  try {
    const event = await prisma.event.findUnique({ where: { id: pinId } });
    if (!event) return res.status(404).json({ error: "Pin not found" });
    if (!event.attendees.includes(userId)) return res.status(403).json({ error: "You haven't joined this event" });
    if (event.checkedInAttendees.includes(userId)) return res.status(400).json({ error: "Already checked in" });
    if (!event.checkInCode || event.checkInCode !== code) return res.status(400).json({ error: "Incorrect code" });

    const updated = await prisma.event.update({
      where: { id: pinId },
      data: { checkedInAttendees: { push: userId } },
    });
    await prisma.profile.update({ where: { userId }, data: { points: { increment: CHECKIN_POINTS } } });

    if (!event.hostRewarded && event.userId) {
      await prisma.event.update({ where: { id: pinId }, data: { hostRewarded: true } });
      await prisma.profile.update({ where: { userId: event.userId }, data: { points: { increment: CHECKIN_POINTS } } });
    }

    res.json({ success: true, pointsAwarded: CHECKIN_POINTS, event: serializeEvent(updated, userId) });
  } catch (error) {
    console.error("Failed to check in:", error);
    res.status(500).json({ error: "Failed to check in" });
  }
});

// approve: host approves a pending join request
app.post('/api/pins/:id/approve', async (req, res) => {
  const pinId = parseInt(req.params.id);
  const hostId = req.user.id;
  const { requesterId } = req.body;

  if (!requesterId) return res.status(400).json({ error: "Missing requesterId" });

  try {
    const event = await prisma.event.findUnique({ where: { id: pinId } });
    if (!event) return res.status(404).json({ error: "Pin not found" });
    if (event.userId !== hostId) return res.status(403).json({ error: "Only the host can approve requests" });
    if (event.attendees.length >= event.maxPax) return res.status(400).json({ error: "Event is full" });

    const updated = await prisma.event.update({
      where: { id: pinId },
      data: {
        pendingRequests: event.pendingRequests.filter(id => id !== requesterId),
        attendees: { push: requesterId },
      },
    });
    res.json(serializeEvent(updated, hostId));
  } catch (error) {
    console.error("Failed to approve request:", error);
    res.status(500).json({ error: "Failed to approve request" });
  }
});

// deny: host denies a pending join request
app.post('/api/pins/:id/deny', async (req, res) => {
  const pinId = parseInt(req.params.id);
  const hostId = req.user.id;
  const { requesterId } = req.body;

  if (!requesterId) return res.status(400).json({ error: "Missing requesterId" });

  try {
    const event = await prisma.event.findUnique({ where: { id: pinId } });
    if (!event) return res.status(404).json({ error: "Pin not found" });
    if (event.userId !== hostId) return res.status(403).json({ error: "Only the host can deny requests" });

    const updated = await prisma.event.update({
      where: { id: pinId },
      data: { pendingRequests: event.pendingRequests.filter(id => id !== requesterId) },
    });
    res.json(serializeEvent(updated, hostId));
  } catch (error) {
    console.error("Failed to deny request:", error);
    res.status(500).json({ error: "Failed to deny request" });
  }
});

// remove-attendee: host removes someone who already joined, for example a
// fake or spam account that got into a public event with no approval step
app.post('/api/pins/:id/remove-attendee', async (req, res) => {
  const pinId = parseInt(req.params.id);
  const hostId = req.user.id;
  const { userId: targetUserId } = req.body;

  if (!targetUserId) return res.status(400).json({ error: "Missing userId" });

  try {
    const event = await prisma.event.findUnique({ where: { id: pinId } });
    if (!event) return res.status(404).json({ error: "Pin not found" });
    if (event.userId !== hostId) return res.status(403).json({ error: "Only the host can remove attendees" });
    if (targetUserId === hostId) return res.status(400).json({ error: "Hosts can't remove themselves this way" });
    if (!event.attendees.includes(targetUserId)) return res.status(400).json({ error: "That user isn't an attendee" });

    const updated = await prisma.event.update({
      where: { id: pinId },
      data: {
        attendees: event.attendees.filter(id => id !== targetUserId),
        checkedInAttendees: event.checkedInAttendees.filter(id => id !== targetUserId),
      },
    });
    res.json(serializeEvent(updated, hostId));
  } catch (error) {
    console.error("Failed to remove attendee:", error);
    res.status(500).json({ error: "Failed to remove attendee" });
  }
});

// DELETE: delete a pin, only if it belongs to the requesting user
app.delete('/api/pins/:id', async (req, res) => {
  const pinId = parseInt(req.params.id); // pin ID comes from the URL e.g. /api/pins/5
  const userId = req.user.id;

  try {
    // find the pin and check it exists
    const event = await prisma.event.findUnique({ where: { id: pinId } });

    if (!event) {
      return res.status(404).json({ error: "Pin not found" });
    }

    // check if the pin belongs to the user making the request
    if (event.userId !== userId) {
      return res.status(403).json({ error: "You can only delete your own pins" }); // exception handling in case of bugs but should not happen 
    }

    await prisma.event.delete({ where: { id: pinId } });
    res.json({ message: "Pin deleted successfully" });
  } catch (error) {
    console.error("Failed to delete pin:", error); // exception handling
    res.status(500).json({ error: "Failed to delete pin from database" });
  }
});

// POST: redeem points for a reward. the cost is always looked up from the
// server's own catalog (REWARDS), never trusted from the client. the update
// only goes through if points >= cost in that same query, so two rapid taps can't
// both succeed and spend the same points twice
app.post('/api/rewards/claim', async (req, res) => {
  const userId = req.user.id;
  const { rewardId } = req.body;

  const reward = REWARDS.find(r => r.id === rewardId);
  if (!reward) return res.status(400).json({ error: "Unknown reward" });

  try {
    const result = await prisma.profile.updateMany({
      where: { userId, points: { gte: reward.cost } },
      data: { points: { decrement: reward.cost } },
    });

    if (result.count === 0) {
      return res.status(400).json({ error: "Not enough points" });
    }

    const profile = await prisma.profile.findUnique({ where: { userId } });
    res.json({ success: true, remainingPoints: profile.points });
  } catch (error) {
    console.error("Failed to claim reward:", error);
    res.status(500).json({ error: "Failed to claim reward" });
  }
});

// POST: create a new post — a photo (already uploaded to Supabase Storage by
// the client) plus an optional caption and an optional link to an event the
// caller hosted or attended. the image bytes never pass through this
// backend, only the resulting public URL does, same pattern as avatar upload
app.post('/api/posts', async (req, res) => {
  const userId = req.user.id;
  const { imageUrl, caption, eventId } = req.body;

  if (!imageUrl) return res.status(400).json({ error: "Missing imageUrl" });

  let resolvedEventId = null;
  if (eventId != null) {
    const parsedEventId = parseInt(eventId);
    try {
      const event = await prisma.event.findUnique({ where: { id: parsedEventId } });
      if (!event) return res.status(404).json({ error: "Linked event not found" });
      const isParticipant = event.userId === userId || event.attendees.includes(userId);
      if (!isParticipant) return res.status(403).json({ error: "You can only tag events you hosted or attended" });
      resolvedEventId = parsedEventId;
    } catch (error) {
      console.error("Failed to validate linked event:", error);
      return res.status(500).json({ error: "Failed to validate linked event" });
    }
  }

  try {
    const post = await prisma.post.create({
      data: {
        userId,
        eventId: resolvedEventId,
        imageUrl,
        caption: caption?.trim() || null,
      },
    });
    res.status(201).json(post);
  } catch (error) {
    console.error("Failed to create post:", error);
    res.status(500).json({ error: "Failed to create post" });
  }
});

// GET: the caller's own posts, most recent first, with the linked event's
// title attached (if any) so the profile grid can show a small tag without
// a separate round trip per post
app.get('/api/posts/mine', async (req, res) => {
  const userId = req.user.id;
  try {
    const posts = await prisma.post.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    const eventIds = [...new Set(posts.map(p => p.eventId).filter(Boolean))];
    let titleById = {};
    if (eventIds.length > 0) {
      const events = await prisma.event.findMany({
        where: { id: { in: eventIds } },
        select: { id: true, title: true },
      });
      titleById = Object.fromEntries(events.map(e => [e.id, e.title]));
    }

    res.json(posts.map(p => ({ ...p, eventTitle: p.eventId ? titleById[p.eventId] || null : null })));
  } catch (error) {
    console.error("Failed to fetch posts:", error);
    res.status(500).json({ error: "Failed to fetch posts" });
  }
});

// DELETE: remove a post, only if it belongs to the requesting user
app.delete('/api/posts/:id', async (req, res) => {
  const postId = parseInt(req.params.id);
  const userId = req.user.id;

  try {
    const post = await prisma.post.findUnique({ where: { id: postId } });
    if (!post) return res.status(404).json({ error: "Post not found" });
    if (post.userId !== userId) return res.status(403).json({ error: "You can only delete your own posts" });

    await prisma.post.delete({ where: { id: postId } });
    res.json({ message: "Post deleted successfully" });
  } catch (error) {
    console.error("Failed to delete post:", error);
    res.status(500).json({ error: "Failed to delete post" });
  }
});

// GET: events the caller is hosting, and events they've joined as a guest,
// this powers the profile page's hosting/attending lists and stat counts. this is
// always scoped to the caller's own verified id (never a client-supplied
// param), and since every returned event either has them as host or as an
// admitted attendee, nothing here ever needs to be hidden
// registered before /api/profile/:userId below so express doesn't match
// "events" as a :userId value
app.get('/api/profile/events', async (req, res) => {
  const userId = req.user.id;
  try {
    const [hosted, attending] = await Promise.all([
      prisma.event.findMany({ where: { userId } }),
      prisma.event.findMany({ where: { attendees: { has: userId }, userId: { not: userId } } }),
    ]);

    const serializedHosted = hosted.map(event => serializeEvent(event, userId));

    // resolve pending requesters' and attendees' usernames in one batch
    // query, so the host's approve/deny/remove UI can show names instead
    // of raw ids
    const idsToResolve = [...new Set(serializedHosted.flatMap(e => [
      ...(e.pendingRequests || []),
      ...(e.attendees || []),
    ]))].filter(id => id !== userId);
    if (idsToResolve.length > 0) {
      const profiles = await prisma.profile.findMany({
        where: { userId: { in: idsToResolve } },
        select: { userId: true, username: true },
      });
      const usernameById = Object.fromEntries(profiles.map(p => [p.userId, p.username]));
      serializedHosted.forEach(event => {
        if (event.pendingRequests?.length) {
          event.pendingRequestProfiles = event.pendingRequests.map(id => ({
            userId: id,
            username: usernameById[id] || 'Unknown user',
          }));
        }
        const otherAttendeeIds = (event.attendees || []).filter(id => id !== userId);
        if (otherAttendeeIds.length > 0) {
          event.attendeeProfiles = otherAttendeeIds.map(id => ({
            userId: id,
            username: usernameById[id] || 'Unknown user',
          }));
        }
      });
    }

    res.json({
      hosted: serializedHosted,
      attending: attending.map(event => serializeEvent(event, userId)),
    });
  } catch (error) {
    console.error("Failed to fetch profile events:", error);
    res.status(500).json({ error: "Failed to fetch profile events" });
  }
});

// GET: check if a profile exists for this user
// ysed after login to decide: go to Landing (has profile) or ProfileSetup (no profile)
// intentionally not restricted to the caller's own id, callers also use this
// to look up other users' display info (e.g. the chat list showing usernames),
// requireAuth above just makes sure the caller is a logged in user at all
app.get('/api/profile/:userId', async (req, res) => {
  const { userId } = req.params;
  try {
    const profile = await prisma.profile.findUnique({ where: { userId } });
    if (!profile) {
      return res.status(404).json({ error: "Profile not found" });
    }
    res.json(profile);
  } catch (error) {
    console.error("Failed to fetch profile:", error);
    res.status(500).json({ error: "Failed to fetch profile" });
  }
});

// POST: create a new profile after first login
// expects all profile fields in the request body
app.post('/api/profile', async (req, res) => {
  const userId = req.user.id;
  const {
    username, bio, age, faculty, degree, year,
    hobbies, interests,
    prefAgeMin, prefAgeMax, prefFaculty, prefYear, prefHobbies, prefInterests,
    lookingFor,
  } = req.body;

  // validate required fields (compulsory, can't be empty in the database)
  if (!username || !age || !faculty || !degree || !year) {
    return res.status(400).json({ error: "Missing required fields" });
  }

  try {
    const profile = await prisma.profile.create({
      data: {
        userId, username, bio,
        age: parseInt(age),
        faculty, degree,
        year: parseInt(year),
        hobbies: hobbies || [],
        interests: interests || [],
        prefAgeMin: parseInt(prefAgeMin) || 18,
        prefAgeMax: parseInt(prefAgeMax) || 30,
        prefFaculty: prefFaculty || [],
        prefYear: prefYear || [],
        prefHobbies: prefHobbies || [],
        prefInterests: prefInterests || [],
        lookingFor: lookingFor || null,
      },
    });
    res.status(201).json(profile);
  } catch (error) {
    console.error("Failed to create profile:", error);
    res.status(500).json({ error: "Failed to create profile" });
  }
});

// PUT: update an existing profile
app.put('/api/profile/:userId', async (req, res) => {
  const { userId } = req.params;
  if (userId !== req.user.id) return res.status(403).json({ error: "You can only update your own profile" });
  const {
    username, bio, age, faculty, degree, year,
    hobbies, interests,
    prefAgeMin, prefAgeMax, prefFaculty, prefYear, prefHobbies, prefInterests,
    lookingFor,
  } = req.body;

  try {
    const profile = await prisma.profile.update({
      where: { userId },
      data: {
        username, bio,
        age: parseInt(age),
        faculty, degree,
        year: parseInt(year),
        hobbies: hobbies || [],
        interests: interests || [],
        prefAgeMin: parseInt(prefAgeMin) || 18,
        prefAgeMax: parseInt(prefAgeMax) || 30,
        prefFaculty: prefFaculty || [],
        prefYear: prefYear || [],
        prefHobbies: prefHobbies || [],
        prefInterests: prefInterests || [],
        lookingFor: lookingFor || null,
      },
    });
    res.json(profile);
  } catch (error) {
    console.error("Failed to update profile:", error);
    res.status(500).json({ error: "Failed to update profile" });
  }
});
// ranked matches
app.get('/api/match/:userId', async (req, res) => {
  const { userId } = req.params;
  if (userId !== req.user.id) return res.status(403).json({ error: "You can only view your own matches" });

  try {
    const me = await prisma.profile.findUnique({ where: { userId } });
    if (!me) return res.status(404).json({ error: 'Profile not found' });

    const others = await prisma.profile.findMany({
      where: { userId: { not: userId } },
    });

    const scoreFn = (me, other) => score(me, other);

    const matches = others
      .map(other => {
        const { points, sharedHobbies, sharedInterests } = scoreFn(me, other);
        const compatibility = Math.min(Math.round((points / 34) * 100), 100);
        return {
          userId: other.userId,
          username: other.username,
          bio: other.bio,
          faculty: other.faculty,
          degree: other.degree,
          year: other.year,
          age: other.age,
          compatibility,
          sharedHobbies,
          sharedInterests,
        };
      })
      .filter(m => m.compatibility > 0)
      .sort((a, b) => b.compatibility - a.compatibility);

    res.json(matches);
  } catch (err) {
    console.error('Match error:', err);
    res.status(500).json({ error: 'Failed to compute matches' });
  }
});

// cloud hosts like Render assign the port dynamically via this env var,
// 5050 is just the local dev fallback
const PORT = process.env.PORT || 5050;
app.listen(PORT, () => console.log(`🚀 SIXSEVEN RAHHHHHHH!!! 🚀 Server kitchen is hot and running on port ${PORT}`));