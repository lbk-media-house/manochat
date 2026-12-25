export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-2 px-6 text-center">
      <h1 className="text-2xl font-semibold">Página não encontrada</h1>
      <p className="text-pretty text-muted-foreground">O endereço pode estar incompleto ou ter sido desativado.</p>
    </main>
  );
}
