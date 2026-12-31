const { CONTROL_ROLES, READ_ROLES } = require('../services/smartgrid/protocol');

// REST and the read-only Socket.IO namespace use the same signed identity.
function authorizeGrid(header, verify, readOnly, done) {
  const token = typeof header === 'string' ? header.replace(/^Bearer\s+/i, '') : '';
  if (!token) return done({ status: 401, message: 'Silakan masuk kembali.' });
  verify(token, (error, user) => {
    if (error || !user?.id) return done({ status: 401, message: 'Sesi tidak berlaku. Silakan masuk kembali.' });
    const roles = readOnly ? READ_ROLES : CONTROL_ROLES;
    if (!roles.includes(user.role)) return done({ status: 403, message: 'Akun ini tidak memiliki izin untuk operasi Smart Grid tersebut.' });
    done(null, user);
  });
}

function createSmartGridAuth(verify, { allowReadOnly = false } = {}) {
  return (req, res, next) => {
    const readOnly = allowReadOnly && req.method === 'GET' && ['/state','/log'].includes(req.path);
    authorizeGrid(req.headers.authorization, verify, readOnly, (error, user) => {
      if (error) return res.status(error.status).json({ error: true, message: error.message });
      req.smartgridUser = { id: user.id, role: user.role };
      next();
    });
  };
}
module.exports = { authorizeGrid, createSmartGridAuth };
