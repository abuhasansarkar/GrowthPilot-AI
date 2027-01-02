"use client";
import Link from "next/link";
import { Button } from "../../../packages/ui/components/button";
import { Message } from "./message";
export default function Failure({ retry }: { retry: () => void }) {
  return (
    <Message title="This page could not be shown">
      <p className="lead">Something went wrong on our side. Try it again.</p>
      <div className="row justify-center">
        <Button onClick={() => retry()}>Try again</Button>
        <Link className="btn-link" href="/">
          Go to the home page
        </Link>
      </div>
    </Message>
  );
}
