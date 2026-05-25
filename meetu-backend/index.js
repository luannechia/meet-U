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

const PORT = 5050;
app.listen(PORT, () => console.log(`🚀 SIXSEVEN RAHHHHHHH!!! 🚀 Server kitchen is hot and running on port ${PORT}`));