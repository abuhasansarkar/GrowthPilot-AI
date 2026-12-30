export type PageIdentity = { id: string; name: string; simulated: boolean };
export type Receipt = {
  page: PageIdentity;
  remoteId: string;
  checkedAt?: string;
  permalink: string | null;
  at: string;
  kind: "photo" | "link";
  simulated: boolean;
  // Networks that check a post after they accept it report this.
  state?: import("./channels").PostState;
};
export type SocialState = {
  revision: number;
  configured: boolean;
  demo: boolean;
  enabled: boolean;
  options: PageIdentity[];
  page: PageIdentity | null;
  health: string;
  expires: string | null;
  scopes: string[];
  notice: string;
};
