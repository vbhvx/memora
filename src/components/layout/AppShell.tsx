'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Navbar } from './Navbar';
import { Sidebar } from './Sidebar';
import { CommandPalette } from './CommandPalette';
import { QuickCaptureModal } from './QuickCaptureModal';
import { apiFetch } from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/ui/Toast';

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isQuickCaptureOpen, setIsQuickCaptureOpen] = useState(false);
  const { user } = useAuth();
  const toast = useToast();
  const [dismissed, setDismissed] = useState(false);

  const resendVerification = async () => {
    try {
      await apiFetch('/api/v1/auth/resend-verification', { method: 'POST', body: '{}' });
      toast.success('Verification email sent.');
    } catch (err: any) {
      toast.error(err.message || 'Could not send the email.');
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setIsQuickCaptureOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleNewNote = async () => {
    try {
      const res = await apiFetch<{ note: { id: string } }>('/api/v1/notes', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Untitled Note',
          content: '',
          plainText: '',
        }),
      });
      router.push(`/notes/${res.note.id}`);
    } catch (err) {
      console.error('Failed to create new note:', err);
      toast.error((err as any)?.message || 'Could not create a note.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-neutral-50/70">
      <Navbar
        onNewNote={handleNewNote}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        onOpenQuickCapture={() => setIsQuickCaptureOpen(true)}
      />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar onNewNote={handleNewNote} />
        <main className="flex-1 overflow-y-auto">
          {user && !user.emailVerifiedAt && !dismissed && (
            <div role="status" className="flex items-center justify-between gap-3 border-b border-neutral-200 bg-neutral-100 px-4 py-2 text-xs text-neutral-800">
              <span>Verify your email to create API keys and use emailed codes. Check your inbox for the link.</span>
              <span className="flex shrink-0 gap-3">
                <button onClick={resendVerification} className="font-semibold underline">Resend email</button>
                <button onClick={() => setDismissed(true)} aria-label="Dismiss" className="text-neutral-500">Dismiss</button>
              </span>
            </div>
          )}
          {children}
        </main>
      </div>
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onNewNote={handleNewNote}
      />
      <QuickCaptureModal
        isOpen={isQuickCaptureOpen}
        onClose={() => setIsQuickCaptureOpen(false)}
      />
    </div>
  );
}
