
require('dotenv').config();

const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');

const demoUsers = [
  {
    full_name: 'Rahul Sharma',
    email: 'rahul@example.com',
    role: 'EMPLOYEE',
    password: 'Employee123!'
  },
  {
    full_name: 'Priya Mehta',
    email: 'priya@example.com',
    role: 'EMPLOYEE',
    password: 'Employee123!'
  },
  {
    full_name: 'Aman Verma',
    email: 'aman@example.com',
    role: 'EMPLOYEE',
    password: 'Employee123!'
  },
  {
    full_name: 'Neha Singh',
    email: 'neha.tech@example.com',
    role: 'TECHNICIAN',
    password: 'Tech123!'
  },
  {
    full_name: 'Arjun',
    email: 'arjun.tech@example.com',
    role: 'TECHNICIAN',
    password: 'Tech123!'
  }
];

async function seedMoreUsers() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME
  });

  try {
    for (const user of demoUsers) {
      const [existing] = await connection.execute(
        'SELECT user_id FROM users WHERE email = ?',
        [user.email]
      );

      if (existing.length > 0) {
        console.log(`Already exists: ${user.email}`);
        continue;
      }

      const hash = await bcrypt.hash(user.password, 10);

      await connection.execute(
        `INSERT INTO users
         (full_name, email, role, password_hash)
         VALUES (?, ?, ?, ?)`,
        [user.full_name, user.email, user.role, hash]
      );

      console.log(`Created: ${user.email} (${user.role})`);
    }
  } finally {
    await connection.end();
  }
}

seedMoreUsers().catch((error) => {
  console.error('Seeding failed:', error.message);
  process.exitCode = 1;
});
