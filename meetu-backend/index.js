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
// Expects: { title, latitude, longitude, userId }
app.post('/api/pins', async (req, res) => {
  const { title, latitude, longitude, userId } = req.body;

  // Basic validation — reject if any field is missing
  if (!title || !latitude || !longitude || !userId) {
    return res.status(400).json({ error: "Missing required fields: title, latitude, longitude, userId" });
  }

  try {
    const newEvent = await prisma.event.create({
      data: { title, latitude, longitude, userId },
    });
    res.status(201).json(newEvent); // 201 = "Created" status code
  } catch (error) {
    console.error("Failed to create pin:", error);
    res.status(500).json({ error: "Failed to save pin to database" });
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
    prefAgeMin, prefAgeMax, prefFaculty, prefYear, prefHobbies, prefInterests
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
    prefAgeMin, prefAgeMax, prefFaculty, prefYear, prefHobbies, prefInterests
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
      },
    });
    res.json(profile);
  } catch (error) {
    console.error("Failed to update profile:", error);
    res.status(500).json({ error: "Failed to update profile" });
  }
});

const PORT = 5050;
app.listen(PORT, () => console.log(`🚀 SIXSEVEN RAHHHHHHH!!! 🚀 Server kitchen is hot and running on port ${PORT}`));