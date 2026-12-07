'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/** Counts a page view once per page change. A random ID kept in this browser lets the counter tell visitors apart. */
export function Beacon() {
  const path = usePathname();
  useEffect(() => {
    let v = '';
    try { v = localStorage.getItem('mb_v') || ''; if (!v) { v = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('mb_v', v); } } catch { v = 'nostore' + Math.random().toString(36).slice(2, 10); }
    const body = JSON.stringify({ p: path, v });
    try { if (!navigator.sendBeacon?.('/api/hit', new Blob([body], { type: 'application/json' }))) fetch('/api/hit', { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'application/json' } }); } catch { /* ignore */ }
  }, [path]);
  return null;
}
