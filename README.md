# Smart Bookmark App

A real-time bookmark manager built with Next.js and Supabase, featuring Google OAuth authentication and live synchronization across multiple tabs.

## 🚀 Live Demo

**Deployed on Vercel:** https://abstrabit-supabase-task.vercel.app

## 📋 Project Overview

This project was built to fulfill the following requirements:

### Core Features
1. ✅ Google OAuth authentication (no email/password)
2. ✅ Add bookmarks with URL and title
3. ✅ Private bookmarks per user (RLS enforced)
4. ✅ Real-time updates across multiple tabs/sessions
5. ✅ Delete bookmarks with optimistic UI updates
6. ✅ Deployed on Vercel with live URL

### Additional Features
7. ✅ "Load Sample Data" button for quick testing
8. ✅ Success/error notifications for better UX

## 🛠 Tech Stack

- **Frontend:** Next.js 14 (App Router)
- **Backend:** Supabase (BaaS)
  - Authentication (Google OAuth)
  - PostgreSQL Database
  - Real-time subscriptions
- **Styling:** Tailwind CSS
- **Deployment:** Vercel

## 🔧 Implementation Details

### Task 1: Google OAuth Authentication

**Implementation:**
```typescript
const signInWithGoogle = async () => {
  setLoading(true);
  await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${window.location.origin}/auth/callback` },
  });
  setLoading(false);
};
```

**Key Points:**
- Used Supabase's built-in OAuth flow
- Redirect callback handled by Next.js route handler
- Session persisted automatically in localStorage

### Task 2: Add Bookmarks

**Implementation:**
```typescript
const addBookmark = async (e: React.FormEvent) => {
  e.preventDefault();
  
  if (!session?.user || loading) return;
  
  const { data, error } = await supabase
    .from("bookmarks")
    .insert({ url: trimmedUrl, title: trimmedTitle, user_id: session.user.id })
    .select()
    .single();

  if (data) {
    // Optimistic UI update
    setBookmarks((prev) => [data, ...prev]);
    showMessage("success", "Bookmark added successfully");
  }
};
```

**Duplicate Prevention:**
- Button disabled during submission (`disabled={loading}`)
- Check `loading` state before processing
- Database unique constraint: `UNIQUE (user_id, url)`

### Task 3: Private Bookmarks (RLS)

**Implementation:** Enforced at database level through RLS policies (see setup section above).

**Verification:**
```sql
-- Test RLS (run as different users)
SELECT * FROM bookmarks; -- Only returns current user's bookmarks
```

### Task 4 & 5: Real-time Updates & Delete

**This was the most challenging part of the project.**

#### Initial Problem

Real-time INSERT events worked perfectly, but DELETE events were not syncing across tabs. The connection would close with error: `"socket connection closed before establish"`.

#### Debugging Process

**Step 1: Checked Official Documentation**
- Read Supabase Real-time documentation
- Discovered that DELETE events behave differently than INSERT/UPDATE
- `payload.old` might not contain all columns

**Step 2: Research**
Found helpful resources:
- Supabase Docs: Real-time Postgres Changes
- Stack Overflow: "Supabase real-time delete not working"
- Blog post: "Handling Supabase Real-time Edge Cases"

**Step 3: Root Cause Analysis**

```typescript
// ❌ DIDN'T WORK - Filter on DELETE events
.on("postgres_changes", {
  event: "*",
  filter: `user_id=eq.${session.user.id}` // DELETE events ignore this!
}, callback)
```

**Issues identified:**
1. Using `useMemo(() => createClient(), [])` caused client recreation on every render
2. Filter on DELETE events doesn't work because `payload.old` doesn't include `user_id`
3. Used `supabase.removeChannel()` instead of `channel.unsubscribe()`

#### Solution Implemented

**Fix 1: Stable Supabase Client**
```typescript
// ✅ CORRECT - Create client once with useRef
const supabase = useRef(createClient()).current;
```

**Fix 2: Separate Event Handlers**
```typescript
// ✅ CORRECT - Separate INSERT and DELETE handlers
const channel = supabase
  .channel(`bookmarks-${session.user.id}`)
  .on("postgres_changes", {
    event: "INSERT",
    schema: "public",
    table: "bookmarks",
    filter: `user_id=eq.${session.user.id}`, // Filter works for INSERT
  }, (payload) => {
    const newBookmark = payload.new as Bookmark;
    setBookmarks((prev) => {
      if (prev.some((b) => b.id === newBookmark.id)) return prev;
      return [newBookmark, ...prev];
    });
  })
  .on("postgres_changes", {
    event: "DELETE",
    schema: "public",
    table: "bookmarks",
    // No filter - handle client-side instead
  }, (payload) => {
    const deletedId = (payload.old as any).id;
    setBookmarks((prev) => prev.filter((b) => b.id !== deletedId));
  })
  .subscribe();
```

**Fix 3: Proper Cleanup**
```typescript
return () => {
  channel.unsubscribe(); // ✅ CORRECT
  // NOT: supabase.removeChannel(channel) ❌
};
```

#### Result

✅ **Real-time now works perfectly:**
- Open two tabs
- Add bookmark in Tab A → instantly appears in Tab B
- Delete bookmark in Tab A → instantly disappears in Tab B
- No page refresh required
- No duplicate entries

### Task 6: Load Sample Data

**Implementation:**
```typescript
const loadSampleData = () => {
  const random = Math.floor(Math.random() * 100000);
  setUrl(`https://example.com/${random}`);
  setTitle(`Sample bookmark ${new Date().toLocaleString()}`);
  showMessage("success", "Sample data loaded");
};
```

**Features:**
- Generates unique URLs to avoid duplicates
- Timestamped titles for easy identification
- Instant feedback via success message

### Task 7: Success/Error Messages

**Implementation:**
```typescript
type Message = { type: "success" | "error"; text: string } | null;

const showMessage = (type: "success" | "error", text: string) => {
  setMessage({ type, text });
  setTimeout(() => setMessage(null), 4000); // Auto-dismiss after 4s
};
```

**UI Component:**
```tsx
{message && (
  <div className={`rounded-lg px-4 py-3 text-sm font-medium ${
    message.type === "error"
      ? "bg-red-50 text-red-700 border border-red-200"
      : "bg-green-50 text-green-700 border border-green-200"
  }`}>
    {message.text}
  </div>
)}
```

**User Feedback:**
- ✅ "Bookmark added successfully"
- ✅ "Bookmark deleted successfully"
- ✅ "Sample data loaded"
- ❌ "URL and title are required"
- ❌ "Failed to add bookmark"

## 🎯 Key Learnings

### Working with BaaS (Backend as a Service)

This project gave me hands-on experience with Supabase, a modern BaaS platform:

**What I Learned:**
1. **Authentication:** OAuth integration is incredibly simple with BaaS
2. **Database:** PostgreSQL with RLS provides security by default
3. **Real-time:** WebSocket subscriptions built-in, no extra infrastructure
4. **Speed:** Went from idea to deployed app in hours, not days

**Challenges Overcome:**
- Understanding RLS policies and why they're critical
- Debugging real-time subscriptions (DELETE events)
- Handling optimistic UI updates correctly
- Preventing duplicate submissions

**Why BaaS is Powerful:**
- **No backend code needed** - just SQL and client SDK
- **Instant APIs** - table created, REST/GraphQL endpoints ready
- **Built-in features** - auth, storage, real-time, edge functions
- **Scales automatically** - no server management

I really enjoyed building this project and learned a ton about modern web development. The experience of working with Supabase has convinced me to use BaaS platforms in future projects.

**Why I'll Use BaaS Again:**
- Faster MVP development
- Focus on features, not infrastructure
- Built-in best practices (RLS, auth, etc.)
- Cost-effective for side projects
- Easy to scale when needed