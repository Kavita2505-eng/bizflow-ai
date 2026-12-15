
const { Client } = require("pg");
require("dotenv").config();

const client = new Client({
  connectionString: process.env.DIRECT_URL,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 10000,
});

async function test() {
  try {
    await client.connect();
    const result = await client.query("SELECT NOW()");
    console.log("DATABASE CONNECTED SUCCESSFULLY");
    console.log(result.rows[0]);
  } catch (error) {
    console.log("DATABASE CONNECTION FAILED");
    console.log("Error:", error.message);
    console.log("Code:", error.code);
  } finally {
    await client.end().catch(() => {});
  }
}

test();
