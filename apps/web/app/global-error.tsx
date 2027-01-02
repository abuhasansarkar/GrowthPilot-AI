"use client";
import "./globals.css";
import { Button } from "../../../packages/ui/components/button";
import { Message } from "./message";
// Only when the frame of all pages fails, so it brings its own.
export default function Failure({ retry }: { retry: () => void }) {
  return (
    <html lang="en">
      <body>
        <title>GrowthPilot</title>
        <Message title="GrowthPilot could not be shown">
          <p className="lead">Your saved work is safe. Try loading it again.</p>
          <Button onClick={() => retry()}>Try again</Button>
        </Message>
      </body>
    </html>
  );
}
