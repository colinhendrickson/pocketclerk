"use client";

import { useState, useTransition } from "react";

import { DraftNotice } from "@/components/kit/draft-notice";
import { useDraftSync } from "@/lib/kit/draft";

import { createStudent } from "./actions";

export interface AddStudentFormProps {
  /** Card heading, rendered above the fields. */
  heading: string;
}

/**
 * Add-student form. A client component so the PIN fields clear as soon as the
 * save succeeds. The PIN is entered twice because the student is not present
 * to test it.
 */
export function AddStudentForm({ heading }: AddStudentFormProps) {
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Autosave: the name is kept on this device until the server confirms. The PIN never is.
  const draft = useDraftSync(
    "add-student",
    { name },
    (saved) => setName(typeof saved.name === "string" ? saved.name : ""),
    (v) => v.name.trim() !== "",
  );

  const mismatch = confirmPin.length === 4 && pin !== confirmPin;
  const ready = name.trim().length >= 2 && /^\d{4}$/.test(pin) && pin === confirmPin;

  function submit() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await createStudent({ displayName: name, pin });
      if (result.ok) {
        setMessage(`${name.trim()} can now sign in with that PIN.`);
        setName("");
        setPin("");
        setConfirmPin("");
        return;
      }
      setError(
        result.error === "duplicate"
          ? "A student with that name is already on the roster."
          : "Check the name and make sure the PIN is four digits.",
      );
    });
  }

  return (
    <section data-tour="add-student" className="card card-border bg-base-100 p-5">
      <h2 className="mb-3 text-lg font-extrabold">{heading}</h2>

      <form
        className="flex flex-wrap items-start gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) submit();
        }}
      >
        <label htmlFor="new-student-name" className="flex flex-col gap-1">
          <span className="text-sm font-bold opacity-70">Name</span>
          <input
            id="new-student-name"
            name="displayName"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
            className="input input-bordered input-sm w-56"
          />
        </label>

        <label htmlFor="new-student-pin" className="flex flex-col gap-1">
          <span className="text-sm font-bold opacity-70">PIN</span>
          <input
            id="new-student-pin"
            name="pin"
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 4))}
            inputMode="numeric"
            // Not "new-password": this PIN belongs to someone else, so the
            // browser must not save or suggest it.
            autoComplete="off"
            aria-describedby="new-student-pin-hint"
            className="input input-bordered input-sm w-24 tabular"
          />
          <span id="new-student-pin-hint" className="max-w-40 text-sm opacity-70">
            Four digits. It cannot be shown again, so tell the student now.
          </span>
        </label>

        <label htmlFor="new-student-pin-confirm" className="flex flex-col gap-1">
          <span className="text-sm font-bold opacity-70">Repeat PIN</span>
          <input
            id="new-student-pin-confirm"
            name="pinConfirm"
            value={confirmPin}
            onChange={(event) =>
              setConfirmPin(event.target.value.replace(/\D/g, "").slice(0, 4))
            }
            inputMode="numeric"
            autoComplete="off"
            aria-invalid={mismatch}
            aria-describedby={mismatch ? "new-student-pin-mismatch" : undefined}
            className={`input input-bordered input-sm w-24 tabular ${
              mismatch ? "input-error" : ""
            }`}
          />
        </label>

        <button type="submit" disabled={!ready || pending} className="btn btn-primary btn-sm mt-6">
          {pending ? "Adding…" : "Add student"}
        </button>
      </form>

      <DraftNotice
        show={draft.restored}
        onStartOver={() => {
          setName("");
          draft.dismiss();
        }}
      />

      {mismatch ? (
        <p id="new-student-pin-mismatch" role="alert" className="mt-3 text-sm font-bold text-error">
          The two PINs do not match.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="alert alert-warning mt-3 rounded-box py-2 text-sm">
          {error}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="alert alert-success mt-3 rounded-box py-2 text-sm">
          {message}
        </p>
      ) : null}
    </section>
  );
}
