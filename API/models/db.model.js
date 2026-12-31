const mysql = require("mysql");
const dbConfig = require("../config/db.config");

// A failed connection is discarded so the next request can connect again.
module.exports = mysql.createPool({
  host: dbConfig.HOST,
  user: dbConfig.USER,
  password: dbConfig.PASSWORD,
  database: dbConfig.DB,
  connectionLimit: 5,
  queueLimit: 50,
  connectTimeout: 10000,
  acquireTimeout: 10000,
});
