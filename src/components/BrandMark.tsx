import React from 'react';

interface BrandMarkProps {
  className?: string;
}

export const BRAND_MARK_SVG_STRING = `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" width="26" height="26" aria-hidden="true">
  <path d="M14.5 4L21 7.5L22 14L14.5 25.5L7 19.5L6 11.5L10 6.5L14.5 4Z" stroke="#047857" stroke-width="1.9" stroke-linejoin="round"/>
  <path d="M10 6.5L11 16.5L14.5 20.5M21 7.5L19 15L14.5 20.5" stroke="#047857" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M17 10.5L14 9L11.5 11.2V14.6L14.3 16.2L17 14.6V12.8H14.5" stroke="#047857" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M15.8 25.5L25.5 24L27 15L19 18.5L15.8 25.5Z" stroke="#047857" stroke-width="1.9" stroke-linejoin="round"/>
  <path d="M15.8 25.5L24 17.5M20 21.5L23.5 21.5M21.8 19.8L21.8 17.2" stroke="#047857" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

export const BrandMark: React.FC<BrandMarkProps> = ({ className = 'h-5 w-5' }) => (
  <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
    <path
      d="M14.5 4L21 7.5L22 14L14.5 25.5L7 19.5L6 11.5L10 6.5L14.5 4Z"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
    <path
      d="M10 6.5L11 16.5L14.5 20.5M21 7.5L19 15L14.5 20.5"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M17 10.5L14 9L11.5 11.2V14.6L14.3 16.2L17 14.6V12.8H14.5"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M15.8 25.5L25.5 24L27 15L19 18.5L15.8 25.5Z"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
    <path
      d="M15.8 25.5L24 17.5M20 21.5L23.5 21.5M21.8 19.8L21.8 17.2"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
