import process from 'node:process';

// The invented family lives there, whatever the zone of this computer is. To be imported first: a date format keeps the zone it was made in.
process.env.TZ = 'Europe/Berlin';
