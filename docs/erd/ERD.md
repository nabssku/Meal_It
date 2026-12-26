# ERD Meal-It

Diagram di bawah dibuat dengan Mermaid (mendukung GitHub/GitLab/VSCode).
Untuk versi gambar yang mudah diekspor ke PNG/PDF, impor `mealit.dbml` ke <https://dbdiagram.io/d>.

```mermaid
erDiagram
    User ||--o| Vendor : "memiliki (1:1)"
    User ||--o{ Account : "punya akun OAuth"
    User ||--o{ Session : "punya sesi login"
    User ||--o{ Order : "membuat"
    User ||--o{ Review : "menulis"
    User ||--o{ MealPlan : "menyusun"
    User ||--o{ WalletLog : "mencatat dompet"
    User ||--o{ PushSubscription : "berlangganan push"
    User ||--o{ UserPremiumSubscription : "membeli premium"
    Vendor ||--o{ Menu : "menjual"
    Vendor ||--o{ Order : "menerima"
    Vendor ||--o{ Review : "menerima"
    Vendor ||--o{ Promotion : "membuat"
    Vendor ||--o{ Advertisement : "memasang"
    Vendor ||--o{ MealPlanPackage : "menjual paket"
    Vendor ||--o{ VendorSubscription : "membeli langganan"
    Order ||--|{ OrderItem : "berisi"
    Order ||--o{ OrderStatusLog : "punya log"
    Order }o--o| Promotion : "memakai promo"
    Menu ||--o{ OrderItem : "dipesan"
    Menu ||--o{ MealPlanItem : "dipilih"
    Menu ||--o{ MealPlanPackageItem : "ada di paket"
    MealPlan ||--|{ MealPlanItem : "berisi"
    MealPlanPackage ||--|{ MealPlanPackageItem : "berisi"

    User {
        string id PK
        string email UK
        string name
        string role
        int dailyBudget
        int walletBalance
        string[] allergies
        string[] preferences
        string premiumPlan
    }

    Account {
        string id PK
        string userId FK
        string provider
        string providerAccountId
    }

    Session {
        string id PK
        string sessionToken UK
        string userId FK
        datetime expires
    }

    Vendor {
        string id PK
        string userId FK,UK
        string name
        string city
        float rating
        boolean isVerified
        boolean isDeliveryEnabled
        int deliveryFee
        string plan
        string subscriptionStatus
    }

    Menu {
        string id PK
        string vendorId FK
        string name
        int price
        int calories
        int protein
        int fat
        int carbs
        string[] tags
        string category
        boolean isAvailable
        int stock
    }

    MealPlanPackage {
        string id PK
        string vendorId FK
        string name
        int price
        int duration
        int totalCalories
    }

    MealPlanPackageItem {
        string id PK
        string packageId FK
        string menuId FK
        int dayNumber
        string mealType
    }

    Order {
        string id PK
        string userId FK
        string vendorId FK
        string promoId FK
        int totalAmount
        string status
        string paymentStatus
        string paymentMethod
        string deliveryMethod
    }

    OrderItem {
        string id PK
        string orderId FK
        string menuId FK
        int quantity
        int price
    }

    OrderStatusLog {
        string id PK
        string orderId FK
        string status
        string message
    }

    Review {
        string id PK
        string userId FK
        string vendorId FK
        int rating
        string comment
    }

    Promotion {
        string id PK
        string vendorId FK
        string title
        string code
        string discountType
        int discountRate
        int discountAmount
        boolean isActive
    }

    MealPlan {
        string id PK
        string userId FK
        datetime date
        string status
        int totalPrice
        int totalCalories
    }

    MealPlanItem {
        string id PK
        string mealPlanId FK
        string menuId FK
        string mealType
        string status
        string paymentStatus
    }

    WalletLog {
        string id PK
        string userId FK
        int amount
        string type
        string note
    }

    Advertisement {
        string id PK
        string vendorId FK
        string title
        boolean isActive
    }

    VendorSubscription {
        string id PK
        string vendorId FK
        string orderId UK
        int amount
        string status
        string paymentStatus
    }

    SubscriptionPricing {
        string id PK
        string name
        int price
        int durationDays
        boolean isActive
    }

    PushSubscription {
        string id PK
        string userId FK
        string endpoint UK
    }

    UserPremiumSubscription {
        string id PK
        string userId FK
        string orderId UK
        int amount
        string status
        string planName
    }

    UserPremiumPricing {
        string id PK
        string name
        int price
        int durationDays
        string[] benefits
        boolean isActive
    }
```

## Ringkasan relasi utama

| Relasi | Kardinalitas |
|---|---|
| User – Vendor | 1 : 1 (`Vendor.userId` unique) |
| Vendor – Menu | 1 : N |
| User – Order / Vendor – Order | 1 : N masing-masing |
| Order – OrderItem | 1 : N |
| Menu – OrderItem | 1 : N |
| Order – OrderStatusLog | 1 : N (cascade) |
| User – Review / Vendor – Review | 1 : N masing-masing |
| Vendor – Promotion | 1 : N, `(vendorId, code)` unique |
| Order – Promotion | N : 1 (opsional, set null) |
| User – MealPlan – MealPlanItem – Menu | 1 : N : 1 |
| Vendor – MealPlanPackage – MealPlanPackageItem – Menu | 1 : N : 1 |
| User – WalletLog | 1 : N |
| Vendor – Advertisement | 1 : N (cascade) |
| User – PushSubscription | 1 : N (cascade) |
| Vendor – VendorSubscription | 1 : N (cascade) |
| User – UserPremiumSubscription | 1 : N (cascade) |
| SubscriptionPricing, UserPremiumPricing | tabel konfigurasi mandiri |
