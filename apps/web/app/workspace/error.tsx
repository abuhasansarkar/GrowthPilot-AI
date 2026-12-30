"use client";
import { Button } from "../../../../packages/ui/components/button";
import { Message } from "../message";
export default function Failure({ retry }: { retry: () => void }) {
  return (
    <Message title="This page could not be shown">
      <p className="lead">Your saved work is safe. Try loading it again.</p>
      <Button onClick={() => retry()}>Try again</Button>
    </Message>
  );
}
