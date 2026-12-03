// components/LegalLinks.tsx - Rules, privacy and terms links shown under each game's menu.
// They open in a new tab so a game in progress is never lost.
import React from 'react';

const LegalLinks: React.FC<{ rules?: string }> = ({ rules }) => {
  const links = [
    ...(rules ? [{ href: rules, label: 'Full rules' }] : []),
    { href: '/privacy/', label: 'Privacy' },
    { href: '/terms/', label: 'Terms' },
  ];
  return (
    <footer className="w-full text-center px-4 py-4">
      <nav aria-label="Rules and legal" className="flex flex-wrap justify-center gap-x-5 gap-y-1">
        {links.map((l) => (
          <a key={l.href} href={l.href} target="_blank" rel="noopener" className="text-xs font-bold text-white/70 underline underline-offset-2 hover:text-white py-1">
            {l.label}
          </a>
        ))}
      </nav>
      <p className="mt-1 text-[11px] font-semibold text-white/50">© 2026 BTLTECH LTD</p>
    </footer>
  );
};

export default LegalLinks;
