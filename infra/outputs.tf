output "vercel_project_id" {
  value = vercel_project.web.id
}

output "render_service_id" {
  value = render_web_service.api.id
}

output "render_url" {
  value = render_web_service.api.url
}

output "supabase_project_ref" {
  value = supabase_project.database.id
}
