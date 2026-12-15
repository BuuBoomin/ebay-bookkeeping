export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      ebay_connections: {
        Row: {
          access_token: string | null;
          access_token_expires_at: string | null;
          backfill_done_through: string | null;
          backfill_from: string | null;
          backfill_started_at: string | null;
          connected_at: string;
          currency: string | null;
          ebay_user_id: string | null;
          ebay_username: string | null;
          environment: string;
          last_error: string | null;
          last_synced_at: string | null;
          listings_error: string | null;
          listings_next_page: number | null;
          listings_pass_started_at: string | null;
          listings_synced_at: string | null;
          marketplace_id: string | null;
          needs_reconnect: boolean;
          postage_error: string | null;
          postage_synced_through: string | null;
          refresh_token: string;
          refresh_token_expires_at: string | null;
          scopes: string | null;
          sign_finances: boolean;
          signing_jwe: string | null;
          signing_key_expires_at: string | null;
          signing_key_id: string | null;
          signing_private_key: string | null;
          sync_started_at: string | null;
          synced_through: string | null;
          time_zone: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          access_token?: string | null;
          access_token_expires_at?: string | null;
          backfill_done_through?: string | null;
          backfill_from?: string | null;
          backfill_started_at?: string | null;
          connected_at?: string;
          currency?: string | null;
          ebay_user_id?: string | null;
          ebay_username?: string | null;
          environment?: string;
          last_error?: string | null;
          last_synced_at?: string | null;
          listings_error?: string | null;
          listings_next_page?: number | null;
          listings_pass_started_at?: string | null;
          listings_synced_at?: string | null;
          marketplace_id?: string | null;
          needs_reconnect?: boolean;
          postage_error?: string | null;
          postage_synced_through?: string | null;
          refresh_token: string;
          refresh_token_expires_at?: string | null;
          scopes?: string | null;
          sign_finances?: boolean;
          signing_jwe?: string | null;
          signing_key_expires_at?: string | null;
          signing_key_id?: string | null;
          signing_private_key?: string | null;
          sync_started_at?: string | null;
          synced_through?: string | null;
          time_zone?: string | null;
          user_id?: string;
        };
        Update: {
          access_token?: string | null;
          access_token_expires_at?: string | null;
          backfill_done_through?: string | null;
          backfill_from?: string | null;
          backfill_started_at?: string | null;
          connected_at?: string;
          currency?: string | null;
          ebay_user_id?: string | null;
          ebay_username?: string | null;
          environment?: string;
          last_error?: string | null;
          last_synced_at?: string | null;
          listings_error?: string | null;
          listings_next_page?: number | null;
          listings_pass_started_at?: string | null;
          listings_synced_at?: string | null;
          marketplace_id?: string | null;
          needs_reconnect?: boolean;
          postage_error?: string | null;
          postage_synced_through?: string | null;
          refresh_token?: string;
          refresh_token_expires_at?: string | null;
          scopes?: string | null;
          sign_finances?: boolean;
          signing_jwe?: string | null;
          signing_key_expires_at?: string | null;
          signing_key_id?: string | null;
          signing_private_key?: string | null;
          sync_started_at?: string | null;
          synced_through?: string | null;
          time_zone?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      ebay_listings: {
        Row: {
          bids: number | null;
          currency: string | null;
          ends_at: string | null;
          image_url: string | null;
          item_id: string;
          listing_type: string | null;
          price: number | null;
          quantity_available: number | null;
          quantity_sold: number | null;
          seen_at: string;
          sku: string | null;
          started_at: string | null;
          title: string;
          url: string | null;
          user_id: string;
          watchers: number | null;
        };
        ComputedFields: never;
        Insert: {
          bids?: number | null;
          currency?: string | null;
          ends_at?: string | null;
          image_url?: string | null;
          item_id: string;
          listing_type?: string | null;
          price?: number | null;
          quantity_available?: number | null;
          quantity_sold?: number | null;
          seen_at?: string;
          sku?: string | null;
          started_at?: string | null;
          title: string;
          url?: string | null;
          user_id?: string;
          watchers?: number | null;
        };
        Update: {
          bids?: number | null;
          currency?: string | null;
          ends_at?: string | null;
          image_url?: string | null;
          item_id?: string;
          listing_type?: string | null;
          price?: number | null;
          quantity_available?: number | null;
          quantity_sold?: number | null;
          seen_at?: string;
          sku?: string | null;
          started_at?: string | null;
          title?: string;
          url?: string | null;
          user_id?: string;
          watchers?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "ebay_listings_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "ebay_connections";
            referencedColumns: ["user_id"];
          },
        ];
      };
      ebay_postage_labels: {
        Row: {
          amount: number;
          ebay_order_id: string;
          label_key: string;
          memo: string | null;
          transacted_at: string;
          transaction_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          ebay_order_id: string;
          label_key: string;
          memo?: string | null;
          transacted_at: string;
          transaction_id: string;
          user_id?: string;
        };
        Update: {
          amount?: number;
          ebay_order_id?: string;
          label_key?: string;
          memo?: string | null;
          transacted_at?: string;
          transaction_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      expenses: {
        Row: {
          amount: number;
          category: string;
          created_at: string;
          description: string;
          id: string;
          notes: string;
          receipt_path: string | null;
          spent_on: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          category?: string;
          created_at?: string;
          description?: string;
          id?: string;
          notes?: string;
          receipt_path?: string | null;
          spent_on?: string;
          user_id?: string;
        };
        Update: {
          amount?: number;
          category?: string;
          created_at?: string;
          description?: string;
          id?: string;
          notes?: string;
          receipt_path?: string | null;
          spent_on?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      items: {
        Row: {
          cost: number;
          created_at: string;
          id: string;
          name: string;
          notes: string;
          purchase_id: string | null;
          status: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          cost?: number;
          created_at?: string;
          id?: string;
          name: string;
          notes?: string;
          purchase_id?: string | null;
          status?: string;
          user_id?: string;
        };
        Update: {
          cost?: number;
          created_at?: string;
          id?: string;
          name?: string;
          notes?: string;
          purchase_id?: string | null;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "items_purchase_id_fkey";
            columns: ["purchase_id"];
            isOneToOne: false;
            referencedRelation: "purchases";
            referencedColumns: ["id"];
          },
        ];
      };
      purchases: {
        Row: {
          created_at: string;
          description: string;
          id: string;
          notes: string;
          purchased_on: string;
          receipt_path: string | null;
          source: string;
          total_cost: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string;
          id?: string;
          notes?: string;
          purchased_on?: string;
          receipt_path?: string | null;
          source?: string;
          total_cost?: number;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          description?: string;
          id?: string;
          notes?: string;
          purchased_on?: string;
          receipt_path?: string | null;
          source?: string;
          total_cost?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      sales: {
        Row: {
          channel: string;
          cost_of_goods: number;
          created_at: string;
          ebay_item_id: string | null;
          ebay_line_item_id: string | null;
          ebay_order_id: string | null;
          ebay_sandbox: boolean;
          fees: number;
          id: string;
          item_id: string | null;
          notes: string;
          postage_from_ebay: number | null;
          refunded: number;
          sale_price: number;
          shipping_charged: number;
          shipping_cost: number;
          sold_on: string;
          title: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          channel?: string;
          cost_of_goods?: number;
          created_at?: string;
          ebay_item_id?: string | null;
          ebay_line_item_id?: string | null;
          ebay_order_id?: string | null;
          ebay_sandbox?: boolean;
          fees?: number;
          id?: string;
          item_id?: string | null;
          notes?: string;
          postage_from_ebay?: number | null;
          refunded?: number;
          sale_price?: number;
          shipping_charged?: number;
          shipping_cost?: number;
          sold_on?: string;
          title: string;
          user_id?: string;
        };
        Update: {
          channel?: string;
          cost_of_goods?: number;
          created_at?: string;
          ebay_item_id?: string | null;
          ebay_line_item_id?: string | null;
          ebay_order_id?: string | null;
          ebay_sandbox?: boolean;
          fees?: number;
          id?: string;
          item_id?: string | null;
          notes?: string;
          postage_from_ebay?: number | null;
          refunded?: number;
          sale_price?: number;
          shipping_charged?: number;
          shipping_cost?: number;
          sold_on?: string;
          title?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sales_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
        ];
      };
      settings: {
        Row: {
          currency: string;
          tax_year_start_month: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          currency?: string;
          tax_year_start_month?: number;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          currency?: string;
          tax_year_start_month?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      background_sync_check: { Args: { p_token: string }; Returns: boolean };
      background_sync_register: {
        Args: { p_url: string };
        Returns: {
          cron_available: boolean;
          last_called_at: string;
          last_run_at: string;
          scheduled: boolean;
          site_url: string;
        }[];
      };
      ebay_import_sales: {
        Args: { p_sales: Json; p_user?: string };
        Returns: {
          added: number;
          updated: number;
        }[];
      };
      ebay_save_listings: {
        Args: { p_listings: Json; p_next_page?: number; p_pass_started: string; p_user?: string };
        Returns: {
          changed: number;
          removed: number;
        }[];
      };
      ebay_save_postage: {
        Args: { p_labels?: Json; p_user?: string };
        Returns: {
          saved: number;
          updated: number;
        }[];
      };
      monthly_summary: {
        Args: { p_end?: string; p_start?: string };
        Returns: {
          cost_of_goods: number;
          expenses_total: number;
          income: number;
          month: string;
          purchases_total: number;
          sales_count: number;
          selling_costs: number;
        }[];
      };
      period_summary: {
        Args: { p_end?: string; p_start?: string };
        Returns: {
          cost_of_goods: number;
          expenses_total: number;
          fees: number;
          income: number;
          purchases_total: number;
          sales_count: number;
          shipping_cost: number;
          stock_cost: number;
          stock_count: number;
        }[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const;
