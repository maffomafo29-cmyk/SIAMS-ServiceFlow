import _ from 'lodash';
module.exports = async (req, res) => {
  res.status(200).json({ ok: true, message: 'lodash works', test: _.capitalize('hello') });
};
