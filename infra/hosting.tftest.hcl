mock_provider "vercel" {}
mock_provider "render" {}
mock_provider "supabase" {}

variables {
  vercel_team_id           = "team_example"
  supabase_organization_id = "example"
  supabase_db_password     = "synthetic-test-only-not-a-password"
}

run "free_hosting" {
  command = plan

  assert {
    condition = (
      render_web_service.api.plan == "free" &&
      render_web_service.api.runtime_source.docker.branch == "main" &&
      render_web_service.api.runtime_source.docker.auto_deploy_trigger == "off" &&
      supabase_project.database.instance_size == "nano" &&
      vercel_project.web.framework == "nextjs"
    )
    error_message = "Keep the free configuration and deploy main through the approval gate."
  }
}
