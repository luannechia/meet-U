require('dotenv').config();

const express = require('express');
const cors = require('cors');

// 1. Bring in your authentication guard middleware
const requireAuth = require('./authMiddleware'); 

const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

const app = express();

app.use(cors());
app.use(express.json());

// API Endpoint to fetch pins from Supabase
app.get('/api/pins', async (req, res) => {
  try {
    const events = await prisma.event.findMany();
    res.json(events);
  } catch (error) {
    console.error("Database query error:", error);
    res.status(500).json({ error: "Failed to fetch pins from database" });
  }
});

app.post('/api/pins', requireAuth, async (req, res) => {
  const { title, latitude, longitude, description } = req.body;

  // Input validation
  if (!title || !latitude || !longitude) {
    return res.status(400).json({ error: "Missing required parameters (title, latitude, longitude)." });
  }

  try {
    // Save directly into db
    const newEvent = await prisma.event.create({
      data: {
        title: title,
        latitude: parseFloat(latitude),
        longitude: parseFloat(longitude),
        description: description || "",
        userId: req.user.id // Plucked securely from the validated Supabase JWT token!
      }
    });

    console.log(`📌 New pin successfully saved to DB by ${req.user.email}: ${title}`);
    res.status(201).json(newEvent);

  } catch (error) {
    console.error("Database write error:", error);
    res.status(500).json({ error: "Failed to save new pin to database." });
  }
});

const PORT = 5050;
app.listen(PORT, () => console.log(`🚀 SIXSEVEN RAHHHHHHH!!! 🚀 Server kitchen is hot and running on port ${PORT}`));