import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { FlightApp } from './FlightApp';
import './ui/theme.css';
import './flight.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <FlightApp />
  </StrictMode>,
);
