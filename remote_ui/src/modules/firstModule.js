// What a part begins with. The weather begins at home, when the mirror knows the town. Its service gets no more of the address than
// a spot within a kilometre, and nothing in the mode in which nothing leaves the house.

const nearby = (degrees) => Math.round(degrees * 100) / 100;

const configFor = ({ household, services }, type, moduleTypes) => {
  const { config } = moduleTypes[type];
  const { name, country, latitude, longitude } = household?.home?.location ?? {};
  if (type !== 'weather' || !name || !Number.isFinite(latitude) || !Number.isFinite(longitude) || services?.llm?.privacyMode === 'local-only') return config;
  return { ...config, location: [name, country].filter(Boolean).join(', '), lat: nearby(latitude), lon: nearby(longitude) };
};

export const firstModule = (tree, type, moduleTypes) => {
  const { seen } = moduleTypes[type];
  return { type, config: configFor(tree, type, moduleTypes), ...(seen && { seen }) };
};
