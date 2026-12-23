import { createContext, useContext } from 'react';
import { pathTo } from '../settings/paths.js';

// The address of the page or the row around a row. A row adds its id to it, so that a link and "Not saved" find it.
export const PlaceContext = createContext('');
export const useAddressOf = (id) => `${useContext(PlaceContext)}${id === undefined ? '' : pathTo(id)}`;
