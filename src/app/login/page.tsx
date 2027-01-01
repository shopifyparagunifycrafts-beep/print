export default async function Login({ searchParams }: { searchParams: Promise<{ wrong?: string }> }) {
  const { wrong } = await searchParams;
  return (
    <div className="card" style={{ maxWidth: 360 }}>
      <h2>Sign in</h2>
      {wrong && <div className="banner error">Wrong password</div>}
      <form method="post" action="/api/login" className="row">
        <label>Password<input type="password" name="password" required autoFocus /></label>
        <button className="primary">Sign in</button>
      </form>
    </div>
  );
}
