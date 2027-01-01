import "@fontsource-variable/vazirmatn";
import "./globals.css";
export const metadata = {
  title: "گیرا | رزرو نوبت",
  description: "تقویم آزمایشی نوبت‌ها",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
