# Send a live draft to WordPress staging

This guide is for the workspace owner. The app creates one private draft on a WordPress test site. It does not publish it.

Use a test site, never the public website of a business. The app cannot tell the two apart.

## 1. Prepare the test site

The site needs:

- its own domain with valid HTTPS and a public IPv4 address, without a login page in front of it
- the WordPress REST API and Application Passwords switched on (both are standard)
- the final address: if example.com redirects to www.example.com, use the second one

Add two pages:

- a service page with a line such as "Service: Driveway cleaning" and a link to the contact page
- a contact page, for example /quote/

In WordPress, open Users, Add New User, and create a user with the role Author. Do not use an administrator: the app refuses it.

Sign in as that Author. Open Profile, Application Passwords, enter a name and choose Add New Application Password. Keep the password in a password manager. Never put it in a chat, in .env or in Git.

## 2. Configure the app

1. Open the workspace. Its ID is the last part of the Brand Hub address.
2. Set these lines in .env:

```
DEMO_ENABLED=false
WP_STAGING_ORIGIN=https://staging.your-domain.com
WP_STAGING_WORKSPACE=the workspace ID
WP_STAGING_WRITES=true
WP_STAGING_PUBLISH=false
```

3. Stop the app and run `node infra/start.mjs --preview` again.

The simulators and the demo figures on the home page are unavailable while DEMO_ENABLED is false. The other channels can then only be exported.

## 3. Use the site as a verified source

1. In Brand Hub, add the site address.
2. Put the file that Brand Hub shows on the site, at /.well-known/growthpilot.txt. Then verify it.
3. Agree to the scan and start it. Approve the service it finds.
4. In Campaign planner, choose that service and the contact page. Plan one WordPress article.
5. Generate drafts in Studio and check the text.

## 4. Send the draft

1. Choose Send for review. Authorized staging is already selected.
2. Enter the Author user name and the Application Password. Choose Check connection. The app shows the author, category and tag lists.
3. Submit the article, read it and approve it.
4. Choose Create staging draft. This is the first step that writes to the site.
5. Choose Open staging post. Compare the title, headings, links and photo.

The password stays in the open page and is sent only for these steps. It is not saved.

## 5. If something goes wrong

| Message                                 | What to do                                                                                                |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| The HTTPS certificate is not valid      | Renew the certificate of the site                                                                         |
| No public IPv4 address                  | Check the domain. Local and private addresses are blocked                                                 |
| The address redirects                   | Use the final address in WP_STAGING_ORIGIN and restart                                                    |
| REST address not found                  | Switch on the REST API, or check a security plugin                                                        |
| Credential revoked or permission denied | Create a new Application Password. Some hosts remove the sign-in header and must allow it                 |
| Use a dedicated non-admin author        | Use a user with the role Author                                                                           |
| Slug already exists                     | Change the slug in Studio, save and ask for approval again                                                |
| Unknown outcome                         | Look in WordPress under Posts, including Trash. Move any copy to Trash, then choose No draft in WordPress |

## 6. Finish

Delete the Application Password in the WordPress profile. Set WP_STAGING_WRITES to false and DEMO_ENABLED to true, then restart the app. To remove the draft, move it to Trash in WordPress. The app never deletes posts.

## Local verification

Keep DEMO_ENABLED=true to work only with simulated WordPress. This blocks the external staging connection even if previous staging settings remain. When demo mode is off and the selected workspace has no staging address, use HTML export or check the workspace configuration before connecting.

## A customer's own website

This page covers the single test site from the server settings. On a production server each workspace connects its own verified website in Approvals, Channels, and scheduled articles are published by the worker. See [the deployment guide](deployment.md).
