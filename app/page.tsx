export default function Home() {
  return (
    <main className="p-8">
      <h1 className="text-3xl font-bold">🚗 CoRoute</h1>
      <p className="mt-2 text-gray-600">
        Share rides with students going your way.
      </p>
      <a href="/login" className="mt-4 inline-block underline">
        Login / Sign up
      </a>
    </main>
  );
}
<a href="/rides" className="mt-2 inline-block underline">
  View rides
</a>