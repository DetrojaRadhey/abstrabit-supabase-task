"use client";

import { useEffect, useState, useRef } from "react";
import { createClient } from "@/lib/supabase";
import type { Bookmark } from "@/lib/types";
import type { Session } from "@supabase/supabase-js";

type Message = { type: "success" | "error"; text: string } | null;

export default function Home() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  const supabase = useRef(createClient()).current;

  const showMessage = (type: "success" | "error", text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 4000);
  };

  // Fetch bookmarks
  useEffect(() => {
    const getSession = async () => {
      const { data: { session: s } } = await supabase.auth.getSession();
      setSession(s ?? null);
    };
    getSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_, newSession) => {
      setSession(newSession ?? null);
    });

    return () => subscription.unsubscribe();
  }, [supabase]);

  // Load bookmarks when session changes
  useEffect(() => {
    if (!session?.user) {
      setBookmarks([]);
      return;
    }

    const loadBookmarks = async () => {
      const { data } = await supabase
        .from("bookmarks")
        .select("*")
        .eq("user_id", session.user.id)
        .order("created_at", { ascending: false });
      
      setBookmarks(data || []);
    };

    loadBookmarks();
  }, [session?.user?.id, supabase]);

  // Real-time subscription
  useEffect(() => {
    if (!session?.user) return;

    const channel = supabase
      .channel(`bookmarks-${session.user.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "bookmarks", filter: `user_id=eq.${session.user.id}` },
        (payload) => {
          const newBookmark = payload.new as Bookmark;
          setBookmarks((prev) => {
            if (prev.some((b) => b.id === newBookmark.id)) return prev;
            return [newBookmark, ...prev];
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "bookmarks" },
        (payload) => {
          const deletedId = (payload.old as any).id;
          setBookmarks((prev) => prev.filter((b) => b.id !== deletedId));
        }
      )
      .subscribe();

    return () => {
      channel.unsubscribe();
    };
  }, [session?.user?.id, supabase]);

  const signInWithGoogle = async () => {
    setLoading(true);
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    setLoading(false);
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  const loadSampleData = () => {
    const random = Math.floor(Math.random() * 100000);
    setUrl(`https://example.com/${random}`);
    setTitle(`Sample bookmark ${new Date().toLocaleString()}`);
    showMessage("success", "Sample data loaded");
  };

  const addBookmark = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!session?.user || loading) return;
    
    const trimmedUrl = url.trim();
    const trimmedTitle = title.trim();
    
    if (!trimmedUrl || !trimmedTitle) {
      showMessage("error", "URL and title are required");
      return;
    }

    setLoading(true);

    try {
      const { data, error: insertError } = await supabase
        .from("bookmarks")
        .insert({ url: trimmedUrl, title: trimmedTitle, user_id: session.user.id })
        .select()
        .single();

      if (insertError) throw insertError;

      // Optimistic update
      if (data) {
        setBookmarks((prev) => {
          if (prev.some((b) => b.id === data.id)) return prev;
          return [data as Bookmark, ...prev];
        });
      }

      setUrl("");
      setTitle("");
      showMessage("success", "Bookmark added successfully");
    } catch (err: any) {
      showMessage("error", err.message || "Failed to add bookmark");
    } finally {
      setLoading(false);
    }
  };

  const deleteBookmark = async (id: number) => {
    // Optimistic update
    setBookmarks((prev) => prev.filter((b) => b.id !== id));

    const { error: deleteError } = await supabase
      .from("bookmarks")
      .delete()
      .eq("id", id);

    if (deleteError) {
      showMessage("error", "Failed to delete bookmark");
      // Rollback on error
      const { data } = await supabase
        .from("bookmarks")
        .select("*")
        .eq("user_id", session?.user?.id)
        .order("created_at", { ascending: false });
      setBookmarks(data || []);
    } else {
      showMessage("success", "Bookmark deleted successfully");
    }
  };

  // Loading state
  if (session === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  // Not signed in
  if (!session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="text-center">
            <h1 className="text-2xl font-semibold text-slate-800">Smart Bookmark</h1>
            <p className="mt-2 text-sm text-slate-600">Sign in with Google to continue</p>
          </div>
          {message && (
            <div
              className={`rounded-lg px-4 py-3 text-sm font-medium ${
                message.type === "error"
                  ? "bg-red-50 text-red-700 border border-red-200"
                  : "bg-green-50 text-green-700 border border-green-200"
              }`}
            >
              {message.text}
            </div>
          )}
          <button
            onClick={signInWithGoogle}
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : (
              <>
                <svg className="h-5 w-5" viewBox="0 0 24 24">
                  <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
                Sign in with Google
              </>
            )}
          </button>
        </div>
      </div>
    );
  }

  // Signed in
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <h1 className="text-lg font-semibold text-slate-800">Smart Bookmark</h1>
          <div className="flex items-center gap-3">
            <span className="text-sm text-slate-600">{session.user?.email}</span>
            <button
              onClick={signOut}
              className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-200"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-6">
        {message && (
          <div
            className={`mb-4 rounded-lg px-4 py-3 text-sm font-medium ${
              message.type === "error"
                ? "bg-red-50 text-red-700 border border-red-200"
                : "bg-green-50 text-green-700 border border-green-200"
            }`}
          >
            {message.text}
          </div>
        )}

        <form onSubmit={addBookmark} className="mb-8 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3">
            <label htmlFor="url" className="mb-1 block text-sm font-medium text-slate-700">
              URL
            </label>
            <input
              id="url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <div className="mb-4">
            <label htmlFor="title" className="mb-1 block text-sm font-medium text-slate-700">
              Title
            </label>
            <input
              id="title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Bookmark title"
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Adding..." : "Add Bookmark"}
            </button>
            <button
              type="button"
              onClick={loadSampleData}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Load Sample
            </button>
          </div>
        </form>

        <section>
          <h2 className="mb-3 text-sm font-medium text-slate-600">
            Your Bookmarks ({bookmarks.length})
          </h2>
          {bookmarks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white py-12 text-center">
              <p className="text-slate-500">No bookmarks yet. Add one above!</p>
            </div>
          ) : (
            <ul className="space-y-2">
              {bookmarks.map((bookmark) => (
                <li
                  key={bookmark.id}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition hover:shadow"
                >
                  <div className="min-w-0 flex-1">
                    <a
                      href={bookmark.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block truncate font-medium text-blue-600 hover:underline"
                    >
                      {bookmark.title}
                    </a>
                    <p className="truncate text-sm text-slate-500">{bookmark.url}</p>
                  </div>
                  <button
                    onClick={() => deleteBookmark(bookmark.id)}
                    className="shrink-0 rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                    aria-label="Delete bookmark"
                  >
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
