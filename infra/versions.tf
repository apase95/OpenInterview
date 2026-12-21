terraform {
  required_version = "= 1.13.5"

  # TF_CLOUD_ORGANIZATION and TF_WORKSPACE select an HCP workspace in Local mode.
  cloud {}

  required_providers {
    vercel = {
      source  = "vercel/vercel"
      version = "5.33.3"
    }
    render = {
      source  = "render-oss/render"
      version = "1.9.2"
    }
    supabase = {
      source  = "supabase/supabase"
      version = "1.12.1"
    }
  }
}
