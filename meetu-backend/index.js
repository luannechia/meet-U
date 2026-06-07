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

const PORT = 5050;
app.listen(PORT, () => console.log(`🚀 SIXSEVEN RAHHHHHHH!!! 🚀 Server kitchen is hot and running on port ${PORT}`));