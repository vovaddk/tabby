export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl bg-owe-soft px-4 py-3 text-sm font-medium text-owe">
      {message}
    </p>
  );
}
