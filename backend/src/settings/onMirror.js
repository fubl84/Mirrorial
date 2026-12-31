// The parts that hang on the mirror: [{ type, config }], also the pages of the ones that take turns. Upright comes first, as on the
// display.
const partsOnMirror = ({ modules, layouts }) => Object.values(layouts).flatMap(({ places }) => places)
  .flatMap(({ id }) => [id, ...(modules[id].config.pages ?? []).map((page) => page.id)])
  .map((id) => modules[id]);

module.exports = { partsOnMirror };
