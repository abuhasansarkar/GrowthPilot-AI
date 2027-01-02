import { Controller, Get, Header, NotFoundException } from "@nestjs/common";
import * as shape from "../../packages/contracts/app";
import {
  androidLinks,
  appleLinks,
  appSettings,
} from "../../packages/providers/app";
import { features } from "../../packages/providers/features";
import { pushReady } from "../../packages/providers/push";
import { Returns } from "./api-body";
import { googleReady, origin } from "./identity";
// What an app needs to know before anybody signs in.
@Controller("v1/app")
export class AppInfo {
  @Get()
  @Returns(shape.appInfo)
  @Header("Cache-Control", "public, max-age=300")
  read(): shape.AppInfo {
    const { minimum, stores, scheme } = appSettings();
    return {
      minimum,
      stores,
      scheme,
      push: pushReady(),
      google: googleReady,
      signUp:
        process.env.APP_ENV === "local" || process.env.SIGNUP_MODE === "open"
          ? "open"
          : "invite",
      features: features(),
      links: {
        website: origin,
        privacy: origin + "/privacy",
        terms: origin + "/terms",
        support: origin + "/support",
        status: origin + "/status",
      },
    };
  }
  // The website serves these two under /.well-known.
  @Get("links/ios")
  @Returns(shape.appleLinks)
  @Header("Cache-Control", "public, max-age=3600")
  ios() {
    const links = appleLinks();
    if (!links) throw new NotFoundException();
    return links;
  }
  @Get("links/android")
  @Returns(shape.androidLinks)
  @Header("Cache-Control", "public, max-age=3600")
  android() {
    const links = androidLinks();
    if (!links) throw new NotFoundException();
    return links;
  }
}
