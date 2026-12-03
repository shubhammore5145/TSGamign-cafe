import React from 'react';
import { Link } from 'react-router-dom';
import { Home, Calendar, Gamepad2, Phone, AlertTriangle } from 'lucide-react';
import { usePageSEO } from '../hooks/usePageSEO';
import './NotFound.css';

export default function NotFound() {
  usePageSEO({
    title: '404 - Level Not Found',
    description: 'The requested page was not found at TS Gaming Café Waluj. Return to home to book your gaming session or browse our games.',
  });

  return (
    <div className="notfound-page page-enter">
      <div className="notfound-card">
        <div className="notfound-glitch-badge">
          <AlertTriangle size={15} />
          <span>Connection Lost</span>
        </div>

        <div className="notfound-code">404</div>
        <h1 className="notfound-title">LEVEL NOT FOUND</h1>

        <p className="notfound-desc">
          Oops! The gaming station or page you're trying to reach doesn't exist, was moved, or the link is broken.
        </p>

        <div className="notfound-actions">
          <Link to="/" className="notfound-btn-primary">
            <Home size={18} />
            <span>Return to Lobby (Home)</span>
          </Link>

          <div className="notfound-links-row">
            <Link to="/booking" className="notfound-link-pill">
              <Calendar size={14} /> Book a Slot
            </Link>
            <Link to="/games" className="notfound-link-pill">
              <Gamepad2 size={14} /> Game Library
            </Link>
            <Link to="/contact" className="notfound-link-pill">
              <Phone size={14} /> Contact Desk
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

