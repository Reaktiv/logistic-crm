
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "companies": {
                  Row: {
                    "color": string | null,"created_at": string,"id": string,"is_active": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string | null,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "color"?: string | null,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"dispatchers": {
                  Row: {
                    "commission_pct": number,"created_at": string,"id": string,"is_active": boolean,"name": string,"sort_order": number,"telegram_id": number | null,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "commission_pct"?: number,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"sort_order"?: number,"telegram_id"?: number | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "commission_pct"?: number,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"sort_order"?: number,"telegram_id"?: number | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"driver_status_log": {
                  Row: {
                    "changed_at": string,"changed_by": string | null,"created_at": string,"driver_id": string,"id": string,"new": NonNullable<Json>,"old": NonNullable<Json>,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_at"?: string,"changed_by"?: string | null,"created_at"?: string,"driver_id": string,"id"?: string,"new": NonNullable<Json>,"old": NonNullable<Json>,"updated_at"?: string
                  }
                  Update: {
                    "changed_at"?: string,"changed_by"?: string | null,"created_at"?: string,"driver_id"?: string,"id"?: string,"new"?: NonNullable<Json>,"old"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "driver_status_log_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "drivers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "driver_status_log_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "v_driver_board"
      referencedColumns: ["id"]
    }
                  ]
                },"driver_statuses": {
                  Row: {
                    "color": string,"created_at": string,"id": string,"is_ready": boolean,"is_system": boolean,"key": string,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string,"created_at"?: string,"id"?: string,"is_ready"?: boolean,"is_system"?: boolean,"key"?: string,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "color"?: string,"created_at"?: string,"id"?: string,"is_ready"?: boolean,"is_system"?: boolean,"key"?: string,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"drivers": {
                  Row: {
                    "company_id": string,"created_at": string,"current_location": string | null,"dispatcher_id": string | null,"home_by": string | null,"home_location": string | null,"id": string,"is_active": boolean,"is_team": boolean,"joined_on": string,"name": string,"notes": string | null,"phone": string | null,"prebook": boolean,"pu_location": string | null,"ready_at": string | null,"ready_tz": string | null,"sort_order": number,"status": string,"status_updated_at": string,"updated_at": string,"weekly_target": number
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"current_location"?: string | null,"dispatcher_id"?: string | null,"home_by"?: string | null,"home_location"?: string | null,"id"?: string,"is_active"?: boolean,"is_team"?: boolean,"joined_on"?: string,"name": string,"notes"?: string | null,"phone"?: string | null,"prebook"?: boolean,"pu_location"?: string | null,"ready_at"?: string | null,"ready_tz"?: string | null,"sort_order"?: number,"status"?: string,"status_updated_at"?: string,"updated_at"?: string,"weekly_target"?: number
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"current_location"?: string | null,"dispatcher_id"?: string | null,"home_by"?: string | null,"home_location"?: string | null,"id"?: string,"is_active"?: boolean,"is_team"?: boolean,"joined_on"?: string,"name"?: string,"notes"?: string | null,"phone"?: string | null,"prebook"?: boolean,"pu_location"?: string | null,"ready_at"?: string | null,"ready_tz"?: string | null,"sort_order"?: number,"status"?: string,"status_updated_at"?: string,"updated_at"?: string,"weekly_target"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "drivers_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "drivers_dispatcher_id_fkey"
      columns: ["dispatcher_id"]
isOneToOne: false
      referencedRelation: "dispatchers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "drivers_status_fkey"
      columns: ["status"]
isOneToOne: false
      referencedRelation: "driver_statuses"
      referencedColumns: ["key"]
    }
                  ]
                },"load_log": {
                  Row: {
                    "action": string,"changed_at": string,"changed_by": string | null,"created_at": string,"id": string,"load_id": string,"new": Json | null,"old": Json | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"changed_at"?: string,"changed_by"?: string | null,"created_at"?: string,"id"?: string,"load_id": string,"new"?: Json | null,"old"?: Json | null,"updated_at"?: string
                  }
                  Update: {
                    "action"?: string,"changed_at"?: string,"changed_by"?: string | null,"created_at"?: string,"id"?: string,"load_id"?: string,"new"?: Json | null,"old"?: Json | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"loads": {
                  Row: {
                    "commission": number | null,"commission_pct": number,"company_id": string,"created_at": string,"created_by": string | null,"dispatcher_id": string,"driver_id": string,"dropoff_at": string,"dropoff_location": string,"dropoff_tz": string,"id": string,"load_id": string,"load_id_norm": string,"miles": number,"pickup_at": string,"pickup_location": string,"pickup_tz": string,"rate": number,"rpm": number | null,"status": Database["public"]['Enums']["load_status"],"updated_at": string,"week_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "commission"?: never,"commission_pct": number,"company_id": string,"created_at"?: string,"created_by"?: string | null,"dispatcher_id": string,"driver_id": string,"dropoff_at": string,"dropoff_location": string,"dropoff_tz": string,"id"?: string,"load_id": string,"load_id_norm": string,"miles": number,"pickup_at": string,"pickup_location": string,"pickup_tz": string,"rate": number,"rpm"?: never,"status"?: Database["public"]['Enums']["load_status"],"updated_at"?: string,"week_start": string
                  }
                  Update: {
                    "commission"?: never,"commission_pct"?: number,"company_id"?: string,"created_at"?: string,"created_by"?: string | null,"dispatcher_id"?: string,"driver_id"?: string,"dropoff_at"?: string,"dropoff_location"?: string,"dropoff_tz"?: string,"id"?: string,"load_id"?: string,"load_id_norm"?: string,"miles"?: number,"pickup_at"?: string,"pickup_location"?: string,"pickup_tz"?: string,"rate"?: number,"rpm"?: never,"status"?: Database["public"]['Enums']["load_status"],"updated_at"?: string,"week_start"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "loads_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "loads_dispatcher_id_fkey"
      columns: ["dispatcher_id"]
isOneToOne: false
      referencedRelation: "dispatchers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "loads_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "drivers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "loads_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "v_driver_board"
      referencedColumns: ["id"]
    }
                  ]
                },"settings": {
                  Row: {
                    "business_tz": string,"created_at": string,"default_commission_pct": number,"id": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_tz"?: string,"created_at"?: string,"default_commission_pct"?: number,"id"?: number,"updated_at"?: string
                  }
                  Update: {
                    "business_tz"?: string,"created_at"?: string,"default_commission_pct"?: number,"id"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "v_dispatcher_week": {
                  Row: {
                    "avg_rpm": number | null,"commission": number | null,"dispatcher_id": string,"dispatcher_name": string,"gross": number | null,"load_count": number,"total_miles": number | null,"week_start": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "loads_dispatcher_id_fkey"
      columns: ["dispatcher_id"]
isOneToOne: false
      referencedRelation: "dispatchers"
      referencedColumns: ["id"]
    }
                  ]
                },"v_driver_board": {
                  Row: {
                    "company_id": string,"company_name": string,"company_sort_order": number,"created_at": string,"current_location": string | null,"current_week_gross": number,"dispatcher_id": string | null,"dispatcher_name": string | null,"home_by": string | null,"home_location": string | null,"id": string,"is_active": boolean,"is_team": boolean,"joined_on": string,"name": string,"notes": string | null,"pct_of_target": number | null,"phone": string | null,"prebook": boolean,"pu_location": string | null,"ready_at": string | null,"ready_tz": string | null,"required": number,"sort_order": number,"status": string,"status_updated_at": string,"updated_at": string,"weekly_target": number
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "drivers_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "drivers_dispatcher_id_fkey"
      columns: ["dispatcher_id"]
isOneToOne: false
      referencedRelation: "dispatchers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "drivers_status_fkey"
      columns: ["status"]
isOneToOne: false
      referencedRelation: "driver_statuses"
      referencedColumns: ["key"]
    }
                  ]
                },"v_weekly_loads": {
                  Row: {
                    "commission": number | null,"commission_pct": number,"company_id": string,"company_name": string,"created_at": string,"dispatcher_id": string,"dispatcher_name": string,"driver_id": string,"driver_is_team": boolean,"driver_name": string,"dropoff_at": string,"dropoff_local": string | null,"dropoff_location": string,"dropoff_tz": string,"id": string,"load_id": string,"load_id_norm": string,"miles": number,"pickup_at": string,"pickup_local": string | null,"pickup_location": string,"pickup_tz": string,"rate": number,"rpm": number | null,"status": Database["public"]['Enums']["load_status"],"updated_at": string,"week_start": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "loads_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "loads_dispatcher_id_fkey"
      columns: ["dispatcher_id"]
isOneToOne: false
      referencedRelation: "dispatchers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "loads_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "drivers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "loads_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "v_driver_board"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "add_load":
{ Args: { "p_dispatcher_id"?: string,"p_driver_id": string,"p_dropoff_local": string,"p_dropoff_location": string,"p_dropoff_tz": string,"p_load_id": string,"p_miles": number,"p_pickup_local": string,"p_pickup_location": string,"p_pickup_tz": string,"p_rate": number,"p_status"?: Database["public"]['Enums']["load_status"] }; Returns: {
              "commission": number | null,
"commission_pct": number,
"company_id": string,
"created_at": string,
"created_by": string | null,
"dispatcher_id": string,
"driver_id": string,
"dropoff_at": string,
"dropoff_location": string,
"dropoff_tz": string,
"id": string,
"load_id": string,
"load_id_norm": string,
"miles": number,
"pickup_at": string,
"pickup_location": string,
"pickup_tz": string,
"rate": number,
"rpm": number | null,
"status": Database["public"]['Enums']["load_status"],
"updated_at": string,
"week_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "loads"
        isOneToOne: true
        isSetofReturn: false
      } },
"business_today":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"business_tz":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"current_week_start":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"default_commission_pct":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"driver_status_fields":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"is_valid_tz":
{ Args: { "p_tz": string }; Returns: boolean
                           },
"load_counts":
{ Args: { "p_status": Database["public"]['Enums']["load_status"] }; Returns: boolean
                           },
"load_id_exists":
{ Args: { "p_exclude_id"?: string,"p_load_id": string }; Returns: boolean
                           },
"normalize_load_id":
{ Args: { "p_load_id": string }; Returns: string
                           },
"run_status_job":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"set_driver_ready":
{ Args: { "p_driver_id": string,"p_ready_local": string,"p_ready_tz": string }; Returns: {
              "company_id": string,
"created_at": string,
"current_location": string | null,
"dispatcher_id": string | null,
"home_by": string | null,
"home_location": string | null,
"id": string,
"is_active": boolean,
"is_team": boolean,
"joined_on": string,
"name": string,
"notes": string | null,
"phone": string | null,
"prebook": boolean,
"pu_location": string | null,
"ready_at": string | null,
"ready_tz": string | null,
"sort_order": number,
"status": string,
"status_updated_at": string,
"updated_at": string,
"weekly_target": number
            }
                          SetofOptions: {
        from: "*"
        to: "drivers"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_load":
{ Args: { "p_dispatcher_id": string,"p_driver_id": string,"p_dropoff_local": string,"p_dropoff_location": string,"p_dropoff_tz": string,"p_id": string,"p_load_id": string,"p_miles": number,"p_pickup_local": string,"p_pickup_location": string,"p_pickup_tz": string,"p_rate": number,"p_status": Database["public"]['Enums']["load_status"] }; Returns: {
              "commission": number | null,
"commission_pct": number,
"company_id": string,
"created_at": string,
"created_by": string | null,
"dispatcher_id": string,
"driver_id": string,
"dropoff_at": string,
"dropoff_location": string,
"dropoff_tz": string,
"id": string,
"load_id": string,
"load_id_norm": string,
"miles": number,
"pickup_at": string,
"pickup_location": string,
"pickup_tz": string,
"rate": number,
"rpm": number | null,
"status": Database["public"]['Enums']["load_status"],
"updated_at": string,
"week_start": string
            }
                          SetofOptions: {
        from: "*"
        to: "loads"
        isOneToOne: true
        isSetofReturn: false
      } },
"validate_load_input":
{ Args: { "p_driver_id": string,"p_dropoff_local": string,"p_dropoff_location": string,"p_dropoff_tz": string,"p_exclude_id"?: string,"p_load_id": string,"p_miles": number,"p_pickup_local": string,"p_pickup_location": string,"p_pickup_tz": string,"p_rate": number }; Returns: undefined
                           },
"week_start_for":
{ Args: { "p_ts": string }; Returns: string
                           }
          }
          Enums: {
            "load_status": "booked"|"in_transit"|"delivered"|"cancelled"|"tonu"|"rejected"|"removed"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "load_status": ["booked", "in_transit", "delivered", "cancelled", "tonu", "rejected", "removed"]
          }
        }
} as const
