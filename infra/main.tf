resource "vercel_project" "web" {
  name      = "openinterview"
  team_id   = var.vercel_team_id
  framework = "nextjs"
}

resource "vercel_project_environment_variable" "api" {
  project_id = vercel_project.web.id
  team_id    = var.vercel_team_id
  target     = ["production"]
  sensitive  = false
  key        = "API_BACKEND_URL"
  value      = render_web_service.api.url
}

resource "render_web_service" "api" {
  name              = "openinterview-api"
  plan              = "free"
  region            = "singapore"
  health_check_path = "/health"

  runtime_source = {
    # Render builds the final Dockerfile stage, which must be api.
    docker = {
      repo_url            = "https://github.com/apase95/OpenInterview"
      branch              = "main"
      dockerfile_path     = "./Dockerfile.backend"
      auto_deploy_trigger = "off"
    }
  }

  lifecycle {
    # Preserve dashboard settings. Refresh still reads service env vars into
    # state, so keep secrets in a separately linked Render environment group.
    ignore_changes = [env_vars]
  }
}

resource "supabase_project" "database" {
  name                         = "openinterview"
  organization_id              = var.supabase_organization_id
  region                       = "ap-southeast-1"
  instance_size                = "nano"
  database_password_wo         = var.supabase_db_password
  database_password_wo_version = 1

  lifecycle {
    prevent_destroy = true
  }
}
