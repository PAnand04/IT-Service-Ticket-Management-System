
require('dotenv').config();

const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

async function seedUsers() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME
  });

  const demoUsers = [
    {
      email: 'employee@example.com',
      password: 'Employee123!'
    },
    {
      email: 'technician@example.com',
      password: 'Tech123!'
    },
    {
      email: 'admin@example.com',
      password: 'Admin123!'
    }
  ];

  try {
    for (const user of demoUsers) {
      const passwordHash = await bcrypt.hash(user.password, 10);

      const [result] = await connection.execute(
        `UPDATE users
         SET password_hash = ?
         WHERE email = ?`,
        [passwordHash, user.email]
      );

      if (result.affectedRows === 0) {
        console.log(`User not found: ${user.email}`);
      } else {
        console.log(`Password hash saved for: ${user.email}`);
      }
    }
  } finally {
    await connection.end();
  }
}

seedUsers().catch(error => {
  console.error('Could not seed demo users:', error.message);
  process.exitCode = 1;
});
