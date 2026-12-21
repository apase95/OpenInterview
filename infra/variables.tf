variable "vercel_team_id" {
  description = "ID of the existing Vercel Hobby team."
  type        = string
  nullable    = false
}

variable "supabase_organization_id" {
  description = "ID of the existing Supabase Free organization."
  type        = string
  nullable    = false
}

variable "supabase_db_password" {
  description = "Supabase database password. Increment database_password_wo_version when rotating it."
  type        = string
  nullable    = false
  sensitive   = true
  ephemeral   = true
}
