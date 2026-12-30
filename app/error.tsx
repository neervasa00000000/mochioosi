"use client";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="intro" style={{ maxWidth: 600, margin: "80px auto", padding: 24 }}>
      <h1>Let’s try again.</h1>
      <p>This page couldn’t finish loading. Your saved wallets are still in this browser.</p>
      <button className="primary-button" onClick={() => retry()}>Try again</button>
      <button className="secondary-button" onClick={() => window.location.reload()}>Reload page</button>
    </main>
  );
}
