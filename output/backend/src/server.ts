import app from "./app";

const PORT = parseInt(process.env["PORT"] ?? "3001", 10);

app.listen(PORT, () => {
  console.log(`URL Shortener API running on http://localhost:${PORT}`);
  console.log(`BASE_URL: ${process.env["BASE_URL"] ?? "http://localhost:3001"}`);
});
