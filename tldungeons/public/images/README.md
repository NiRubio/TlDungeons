Place static image assets used by the application interface in this folder.
Vite serves these files from `/images/<filename>`, for example `/images/logo.png`.

Images uploaded by room participants are stored separately through the configured
Cloudflare R2 bucket; they do not belong in this folder.
