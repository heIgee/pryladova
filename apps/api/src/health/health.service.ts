import { Injectable } from "@nestjs/common";
import { SupabaseService } from "../persistence/supabase.service.js";

@Injectable()
export class HealthService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async isReady(): Promise<boolean> {
    if (!this.supabaseService.isConfigured()) {
      return false;
    }

    return this.supabaseService.pingHubSettings();
  }
}
