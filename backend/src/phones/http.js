// The phones outside over HTTP, for the card under System. All of it happens at once and is no save.

const { PublicError, answerWithError } = require('../security/errors');

const registerPhoneRoutes = (app, { checkCode, limitExpensive, phones }) => {
  const answer = (failure, handler) => async (req, res) => {
    try {
      res.json(await handler(req));
    } catch (error) {
      answerWithError(res, failure, error);
    }
  };

  app.get('/api/phones', answer('The phones could not be read', () => phones.show()));

  // { server } or { isOn }
  app.put('/api/phones', limitExpensive, answer('Nothing was changed', ({ body }) => {
    if (typeof body.server === 'string') return phones.setServer(body.server);
    if (typeof body.isOn === 'boolean') return phones.switchTo(body.isOn);
    throw new PublicError('server has to be a text, or isOn true or false.', 400, 'wrong_type');
  }));
  app.post('/api/phones/new-address', limitExpensive, answer('The address is still the old one', () => phones.makeNewAddress()));

  // Whoever finds a device that is in could let in a phone of his own, so this asks for the PIN.
  app.post('/api/phones/pairing', limitExpensive, answer('No phone was added', async (req) => {
    await checkCode(req);
    return phones.invite(req.body);
  }));
  app.post('/api/phones/pairing/yes', limitExpensive, answer('The phone was not let in', ({ body }) => phones.letIn(body.number)));
  app.delete('/api/phones/pairing', limitExpensive, answer('The code is still open', () => phones.turnAway()));

  app.delete('/api/phones/:id', limitExpensive, answer('The phone can still write', ({ params }) => phones.remove(params.id)));
};

module.exports = { registerPhoneRoutes };
