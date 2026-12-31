const express = require('express');
const jwt = require('jsonwebtoken');
const { createSmartGridAuth } = require('../middleware/smartgrid-auth');
const { service } = require('../services/smartgrid/runtime');

module.exports = app => {
  const router = express.Router();
  router.use(createSmartGridAuth((token, callback) => jwt.verify(token, process.env.SECRET_KEY, callback), { allowReadOnly: true }));
  router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  const log = require('../services/smartgrid/hmi-log');
  log.start(service);
  router.get('/log', log.page);
  router.get('/state', (req, res) => res.json(service.state()));
  const write = (kind, field) => async (req, res) => {
    try {
      const body = req.body;
      if (!body || Array.isArray(body) || Object.keys(body).length !== 1 || !Object.hasOwn(body, field)) {
        return res.status(400).json({ error: true, message: `Isi perintah harus memuat ${field} saja. Target berlaku global; pemilihan sumber cluster hanya rencana praktikum.` });
      }
      res.status(202).json(await service.send(kind, body[field]));
    } catch (error) {
      res.status(error.status || 500).json({ error: true, message: error.status ? error.message : 'Layanan Smart Grid mengalami gangguan.' });
    }
  };
  router.post('/target', write('target', 'voltage'));
  router.post('/reset', write('reset', 'sourceId'));
  app.use('/smartgrid', router);
};
