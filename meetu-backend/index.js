require('dotenv').config();

const express = require('express');
const cors = require('cors');

// Prisma 7 Requirements: Import the client AND the new PostgreSQL driver adapters
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { Pool } = require('pg');

//Creating the raw connection pool using the .env string
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

//Wrap it inside Prisma's official driver adapter
const adapter = new PrismaPg(pool);

//Pass the adapter straight into the Prisma Client constructor
const prisma = new PrismaClient({ adapter });

const app = express();

app.use(cors());
app.use(express.json());

// GET /api/pins — fetch all pins from the database
app.get('/api/pins', async (req, res) => {
  try {
    const events = await prisma.event.findMany();
    res.json(events);
  } catch (error) {
    console.error("Database query error:", error);
    res.status(500).json({ error: "Failed to fetch pins from database" });
  }
});

// POST /api/pins — save a new pin to the database
app.post('/api/pins', async (req, res) => {
  const { title, latitude, longitude, userId, description, maxPax, isPrivate } = req.body;

  if (!title || !latitude || !longitude || !userId) {
    return res.status(400).json({ error: "Missing required fields: title, latitude, longitude, userId" });
  }

  try {
    const newEvent = await prisma.event.create({
      data: {
        title, latitude, longitude, userId,
        description: description || null,
        maxPax: parseInt(maxPax) || 1,
        isPrivate: isPrivate || false,
        attendees: [userId],
        pendingRequests: [],
      },
    });
    res.status(201).json(newEvent);
  } catch (error) {
    console.error("Failed to create pin:", error);
    res.status(500).json({ error: "Failed to save pin to database" });
  }
});

// POST /api/pins/:id/join — join a public event or request to join a private one
app.post('/api/pins/:id/join', async (req, res) => {
  const pinId = parseInt(req.params.id);
  const { userId } = req.body;

  if (!userId) return res.status(400).json({ error: "Missing userId" });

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
      return res.json({ status: 'pending', event: updated });
    } else {
      const updated = await prisma.event.update({
        where: { id: pinId },
        data: { attendees: { push: userId } },
      });
      return res.json({ status: 'joined', event: updated });
    }
  } catch (error) {
    console.error("Failed to join pin:", error);
    res.status(500).json({ error: "Failed to join event" });
  }
});

// POST /api/pins/:id/approve — host approves a pending join request
app.post('/api/pins/:id/approve', async (req, res) => {
  const pinId = parseInt(req.params.id);
  const { hostId, requesterId } = req.body;

  if (!hostId || !requesterId) return res.status(400).json({ error: "Missing hostId or requesterId" });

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
    res.json(updated);
  } catch (error) {
    console.error("Failed to approve request:", error);
    res.status(500).json({ error: "Failed to approve request" });
  }
});

// POST /api/pins/:id/deny — host denies a pending join request
app.post('/api/pins/:id/deny', async (req, res) => {
  const pinId = parseInt(req.params.id);
  const { hostId, requesterId } = req.body;

  if (!hostId || !requesterId) return res.status(400).json({ error: "Missing hostId or requesterId" });

  try {
    const event = await prisma.event.findUnique({ where: { id: pinId } });
    if (!event) return res.status(404).json({ error: "Pin not found" });
    if (event.userId !== hostId) return res.status(403).json({ error: "Only the host can deny requests" });

    const updated = await prisma.event.update({
      where: { id: pinId },
      data: { pendingRequests: event.pendingRequests.filter(id => id !== requesterId) },
    });
    res.json(updated);
  } catch (error) {
    console.error("Failed to deny request:", error);
    res.status(500).json({ error: "Failed to deny request" });
  }
});

// DELETE /api/pins/:id — delete a pin, only if it belongs to the requesting user
// Expects: { userId } in the request body
app.delete('/api/pins/:id', async (req, res) => {
  const pinId = parseInt(req.params.id); // pin ID comes from the URL e.g. /api/pins/5
  const { userId } = req.body;

  if (!userId) {
    return res.status(400).json({ error: "Missing userId" });
  }

  try {
    // Find the pin and check it exists
    const event = await prisma.event.findUnique({ where: { id: pinId } });

    if (!event) {
      return res.status(404).json({ error: "Pin not found" });
    }

    // Check the pin belongs to the user making the request
    if (event.userId !== userId) {
      return res.status(403).json({ error: "You can only delete your own pins" });
    }

    await prisma.event.delete({ where: { id: pinId } });
    res.json({ message: "Pin deleted successfully" });
  } catch (error) {
    console.error("Failed to delete pin:", error);
    res.status(500).json({ error: "Failed to delete pin from database" });
  }
});

// GET /api/profile/:userId — check if a profile exists for this user
// Used after login to decide: go to Landing (has profile) or ProfileSetup (no profile)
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

// POST /api/profile — create a new profile after first login
// Expects all profile fields in the request body
app.post('/api/profile', async (req, res) => {
  const {
    userId, username, bio, age, faculty, degree, year,
    hobbies, interests,
    prefAgeMin, prefAgeMax, prefFaculty, prefYear, prefHobbies, prefInterests,
    lookingFor,
  } = req.body;

  // Validate required fields
  if (!userId || !username || !age || !faculty || !degree || !year) {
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

// PUT /api/profile/:userId — update an existing profile
app.put('/api/profile/:userId', async (req, res) => {
  const { userId } = req.params;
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
//ranked matches
app.get('/api/match/:userId', async (req, res) => {
  const { userId } = req.params;

  try {
    const me = await prisma.profile.findUnique({ where: { userId } });
    if (!me) return res.status(404).json({ error: 'Profile not found' });

    const others = await prisma.profile.findMany({
      where: { userId: { not: userId } },
    });

    const score = (me, other) => {
      let points = 0;

      const sharedHobbies = me.hobbies.filter(h => other.hobbies.includes(h));
      points += sharedHobbies.length * 2;
      const mutualHobbyPref = sharedHobbies.filter(h => me.prefHobbies.includes(h) && other.prefHobbies.includes(h));
      points += mutualHobbyPref.length;

      const sharedInterests = me.interests.filter(i => other.interests.includes(i));
      points += sharedInterests.length * 2;
      const mutualInterestPref = sharedInterests.filter(i => me.prefInterests.includes(i) && other.prefInterests.includes(i));
      points += mutualInterestPref.length;

      if (me.prefFaculty.length === 0 || me.prefFaculty.includes(other.faculty)) points += 3;
      if (other.prefFaculty.length === 0 || other.prefFaculty.includes(me.faculty)) points += 3;

      if (me.prefYear.length === 0 || me.prefYear.includes(other.year)) points += 2;
      if (other.prefYear.length === 0 || other.prefYear.includes(me.year)) points += 2;

      if (other.age >= me.prefAgeMin && other.age <= me.prefAgeMax) points += 2;
      if (me.age >= other.prefAgeMin && me.age <= other.prefAgeMax) points += 2;

      // Both users want the same group size — strong signal of compatibility
      if (me.lookingFor && other.lookingFor && me.lookingFor === other.lookingFor) points += 4;

      return { points, sharedHobbies, sharedInterests };
    };

    const matches = others
      .map(other => {
        const { points, sharedHobbies, sharedInterests } = score(me, other);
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

const PORT = 5050;
app.listen(PORT, () => console.log(`🚀 SIXSEVEN RAHHHHHHH!!! 🚀 Server kitchen is hot and running on port ${PORT}`));