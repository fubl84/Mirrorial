// The files of the live picture: the display app for the browser, which the settings page shows in a frame. They lie in
// remote_ui/dist/preview/<commit>/, each only as .gz: every browser takes that, and a Pi Zero sends it without working.

const fs = require('fs/promises');
const path = require('path');

const registerPreviewRoutes = (app, { paths }) => {
  const root = path.join(paths.publicUi, 'preview');

  // The page does not know the commit. It asks here and goes on to the address that a browser may keep for good.
  app.get('/preview', async (req, res) => {
    const [commit] = await fs.readdir(root).catch(() => []);
    res.set('Cache-Control', 'no-store');
    return commit ? res.redirect(`/preview/${commit}/`) : res.status(404).end();
  });

  app.get('/preview/*', (req, res) => {
    const file = req.params[0].replace(/\/$/, '/index.html');
    res.set({ 'X-Frame-Options': 'SAMEORIGIN', 'Content-Encoding': 'gzip' });
    res.type(path.extname(file) || 'text/plain');
    res.sendFile(`${file}.gz`, { root, maxAge: '365d', immutable: true }, (error) => {
      if (error && !res.headersSent) {
        res.removeHeader('Content-Encoding');
        // Never the settings page in its place: it would open in its own frame.
        res.status(404).set('Cache-Control', 'no-store').end();
      }
    });
  });
};

module.exports = { registerPreviewRoutes };
