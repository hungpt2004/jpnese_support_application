init().catch((error) => {
  console.error("Application initialization failed", error);
  document.body.textContent = error.message;
});
