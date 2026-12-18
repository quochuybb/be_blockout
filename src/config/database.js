const { Sequelize } = require('sequelize');
require('dotenv').config();

const useSsl =
    process.env.DB_SSL === 'true' ||
    (process.env.DB_SSL !== 'false' &&
        Boolean(process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('localhost')));

const dialectOptions = useSsl
    ? {
          ssl: {
              require: true,
              rejectUnauthorized: false,
          },
      }
    : {};

const sequelize = process.env.DATABASE_URL
    ? new Sequelize(process.env.DATABASE_URL, {
          dialect: 'postgres',
          logging: false,
          dialectOptions,
      })
    : new Sequelize(
          process.env.DB_NAME,
          process.env.DB_USER,
          process.env.DB_PASSWORD,
          {
              host: process.env.DB_HOST,
              port: Number(process.env.DB_PORT) || 5432,
              dialect: 'postgres',
              logging: false,
              dialectOptions,
          }
      );

const connectDB = async () => {
    try {
        await sequelize.authenticate();
        console.log('✅ Connection to PostgreSQL (BlockOut) established successfully.');
    } catch (error) {
        console.error('❌ Unable to connect to PostgreSQL:', error.message);
        throw error;
    }
};

module.exports = { sequelize, connectDB };
