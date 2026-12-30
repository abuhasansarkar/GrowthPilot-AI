import Link from "next/link";
import { Message } from "../message";
export default function NotFound() {
  return (
    <Message title="This page is not available">
      <p className="lead">
        The link may be old, or you may not have access to this workspace.
      </p>
      <Link className="btn-link primary" href="/workspace">
        Go to my workspaces
      </Link>
    </Message>
  );
}
