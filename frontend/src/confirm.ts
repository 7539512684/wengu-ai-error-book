import { shallowRef } from 'vue';
interface Request {
  message: string;
  label: string;
  destructive: boolean;
  resolve: (answer: boolean) => void;
}
export const confirmation = shallowRef<Request>();
export function ask(message: string, label: string, destructive = false) {
  // A second navigation request must never bypass a pending confirmation.
  if (confirmation.value) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    confirmation.value = { message, label, destructive, resolve };
  });
}
export function answer(accepted = false) {
  const request = confirmation.value;
  confirmation.value = undefined;
  request?.resolve(accepted);
}
