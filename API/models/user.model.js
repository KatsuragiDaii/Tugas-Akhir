const { promisify } = require("node:util");
const { randomUUID } = require("node:crypto");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const events = new (require("node:events").EventEmitter)();
exports.onChange = listener => events.on("change",listener);
const pool = require("./db.model");

const query = (db, ...args) => promisify(db.query).call(db, ...args);
const publicUser = ({ id, name, role }) => ({ id, name, role });
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const roles = ["admin", "dosen", "asisten", "praktikan"];

exports.create = () => query(pool, `CREATE TABLE IF NOT EXISTS users (
  id int NOT NULL AUTO_INCREMENT PRIMARY KEY, name varchar(255) NOT NULL UNIQUE,
  password varchar(255) NOT NULL, refresh_token varchar(255) NOT NULL DEFAULT '',
  role enum('root','admin','dosen','asisten','praktikan') DEFAULT 'praktikan'
) ENGINE=InnoDB DEFAULT CHARSET=utf8`);

function revision(row) {
  return row.refresh_token?.startsWith("session:") ? row.refresh_token.slice(8) : "";
}

function session(row) {
  return { ...publicUser(row), token: jwt.sign({ id: row.id, role: row.role, rev: revision(row) },
    process.env.SECRET_KEY, { expiresIn: "1d" }) };
}

function validate(row, claims) {
  if (!row || row.role !== claims.role || revision(row) !== (claims.rev ?? ""))
    fail(401, "Sesi berubah. Silakan masuk kembali.");
}

exports.verify = (token, done) => {
  jwt.verify(token, process.env.SECRET_KEY, { algorithms: ["HS256"] }, (err, claims) => {
    if (err || !Number.isSafeInteger(claims?.id)) return done(err || Error("Sesi tidak valid"));
    query(pool, "SELECT id,name,role,refresh_token FROM users WHERE id=?", [claims.id])
      .then(([row]) => { validate(row, claims); return { ...claims, name: row.name }; })
      .then(user => done(null, user), done);
  });
};

exports.login = async ({username, password}) => {
  if (typeof username !== "string" || typeof password !== "string") fail(400, "Lengkapi data login.");
  const [row] = await query(pool, "SELECT * FROM users WHERE name=? LIMIT 1", [username.trim()]);
  if (!row || !await bcrypt.compare(password, row.password)) fail(401, "Nama pengguna atau kata sandi salah.");
  return session(row);
};

exports.list = async actor => {
  if (!["root","admin","dosen","asisten"].includes(actor.role)) fail(403, "Akses ditolak.");
  return query(pool, "SELECT id,name,role FROM users ORDER BY name");
};

exports.update = async (actor, action, body) => {
  const self = action === "profile";
  if (!self && !["admin","root"].includes(actor.role)) fail(403, "Hanya admin dapat mengelola akun.");
  if (!self && action !== "insert" && (!Number.isSafeInteger(body.id) || body.id === actor.id))
    fail(400, "Gunakan Profil untuk mengubah akun sendiri.");
  if (self && (body.role !== undefined || body.id !== undefined)) fail(403, "Peran tidak dapat diubah melalui profil.");
  const rename = ["profile","insert","edit"].includes(action);
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (rename && (!name || name.length > 255 || /[\x00-\x1f\x7f]/.test(name))) fail(400, "Nama pengguna tidak valid.");
  if (rename && !self && !roles.includes(body.role)) fail(400, "Pilih peran yang tersedia.");
  let hash;
  if (action === "insert" || action === "password" || (self && body.password !== undefined)) {
    if (typeof body.password !== "string" || body.password.trim().length < 10 || Buffer.byteLength(body.password) > 72)
      fail(400, "Kata sandi minimal 10 karakter dan maksimal 72 byte.");
    hash = await bcrypt.hash(body.password, 12);
  }
  const db = await promisify(pool.getConnection).call(pool);
  try {
    await query(db, "START TRANSACTION");
    // Serialize directory changes on existing installations without a unique name index.
    const users = await query(db, "SELECT id,role,refresh_token FROM users ORDER BY id FOR UPDATE");
    validate(users.find(u => u.id === actor.id), actor);
    const id = self ? actor.id : body.id;
    const target = users.find(u => u.id === id);
    if (action !== "insert" && !target) fail(404, "Akun tidak ditemukan.");
    if (!self && action !== "insert" && target?.role === "root") fail(403, "Akun root dilindungi.");
    if (self) {
      const [current] = await query(db, "SELECT password FROM users WHERE id=?", [id]);
      if (typeof body.currentPassword !== "string" || !await bcrypt.compare(body.currentPassword, current.password))
        fail(403, "Kata sandi saat ini salah.");
    }
    if (rename) {
      const matches = await query(db, "SELECT id FROM users WHERE name=? FOR UPDATE", [name]);
      if (matches.some(u => action === "insert" || u.id !== id)) fail(409, "Nama pengguna sudah digunakan.");
    }
    const fields = { refresh_token: "session:" + randomUUID() };
    if (hash) fields.password = hash;
    if (rename) fields.name = name;
    if (rename && !self) fields.role = body.role;
    let result;
    if (action === "insert") {
      const created = await query(db, "INSERT INTO users SET ?", [fields]);
      result = { id: created.insertId, name, role: body.role };
    } else if (action === "delete") {
      await query(db, "DELETE FROM users WHERE id=?", [id]);
      result = { id };
    } else {
      await query(db, "UPDATE users SET ? WHERE id=?", [fields,id]);
      result = self ? session({ ...target, ...fields }) : { id };
    }
    await query(db, "COMMIT");
    if (action !== "insert") events.emit("change",id);
    return result;
  } catch (error) {
    await query(db, "ROLLBACK").catch(() => db.destroy());
    throw error;
  } finally { db.release(); }
};
