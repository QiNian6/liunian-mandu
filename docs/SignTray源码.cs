using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.ServiceProcess;
using System.Threading;
using System.Windows.Forms;

namespace SignTray
{
    static class Program
    {
        static Mutex _mutex;

        [STAThread]
        static void Main()
        {
            bool created;
            _mutex = new Mutex(true, "SignTray_SingleInstance", out created);
            if (!created) return;

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new TrayApp());
        }
    }

    class TrayApp : ApplicationContext
    {
        private NotifyIcon _icon;
        private System.Windows.Forms.Timer _timer;

        private bool _tunnelUp;
        private bool _signUp;

        private const string SIGN_NAME = "SignWeb";
        private const string TUNNEL_NAME = "Cloudflared";

        // ★★★ 改成你自己的域名（双击托盘和右键「打开流年漫渡」会打开它）★★★
        private const string SITE_URL = "https://你的域名";

        private MenuItem _miStatus;
        private MenuItem _miTunnel;
        private MenuItem _miSign;

        public TrayApp()
        {
            _icon = new NotifyIcon();
            _icon.Visible = true;
            _icon.Text = "流年漫渡";

            var menu = new ContextMenu();

            _miStatus = new MenuItem("检查中…") { Enabled = false };
            menu.MenuItems.Add(_miStatus);
            menu.MenuItems.Add("-");

            _miTunnel = new MenuItem("隧道：检查中…");
            _miTunnel.Click += (s, e) => RestartService(TUNNEL_NAME);
            menu.MenuItems.Add(_miTunnel);

            _miSign = new MenuItem("学习通：检查中…");
            _miSign.Click += (s, e) => RestartService(SIGN_NAME);
            menu.MenuItems.Add(_miSign);

            menu.MenuItems.Add("-");
            menu.MenuItems.Add(new MenuItem("打开流年漫渡", (s, e) => OpenUrl(SITE_URL)));
            menu.MenuItems.Add("-");
            menu.MenuItems.Add(new MenuItem("重启全部服务", (s, e) => { RestartService(TUNNEL_NAME); RestartService(SIGN_NAME); }));
            menu.MenuItems.Add(new MenuItem("退出", (s, e) => Quit()));

            _icon.ContextMenu = menu;
            _icon.DoubleClick += (s, e) => OpenUrl(SITE_URL);

            _timer = new System.Windows.Forms.Timer();
            _timer.Interval = 3000;
            _timer.Tick += (s, e) => Refresh();
            _timer.Start();

            Refresh();
        }

        private ServiceController Get(string name)
        {
            try
            {
                var sc = new ServiceController(name);
                var _ = sc.Status;
                return sc;
            }
            catch { return null; }
        }

        private void Refresh()
        {
            try
            {
                var t = Get(TUNNEL_NAME);
                _tunnelUp = t != null && IsRunning(t);

                var s = Get(SIGN_NAME);
                _signUp = s != null && IsRunning(s);


                int up = (_tunnelUp ? 1 : 0) + (_signUp ? 1 : 0);
                Color color = up == 2 ? Color.FromArgb(22, 163, 74)
                            : up == 1 ? Color.FromArgb(234, 179, 8)
                                      : Color.FromArgb(220, 38, 38);

                string summary = up == 2 ? "全部正常" : up == 1 ? "部分异常" : "服务已停";

                _miStatus.Text = summary;
                _miTunnel.Text = "隧道：" + (_tunnelUp ? "运行中" : "已停止") + "（点击重启）";
                _miSign.Text = "学习通：" + (_signUp ? "运行中" : "已停止") + "（点击重启）";

                string tip = summary + "\r\n"
                           + "隧道：" + (_tunnelUp ? "运行中" : "已停止") + "\r\n"
                           + "学习通：" + (_signUp ? "运行中" : "已停止");

                SetIcon(color, up);
                SetTip(tip);
            }
            catch { }
        }

        private bool IsRunning(ServiceController sc)
        {
            return sc.Status == ServiceControllerStatus.Running;
        }

        private bool ProbeUrl(string url)
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create(url);
                req.Timeout = 800;
                req.Method = "GET";
                req.Proxy = null;
                using (var resp = req.GetResponse())
                    return true;
            }
            catch (WebException wex)
            {
                var r = wex.Response as HttpWebResponse;
                return r != null; // 有响应就说明服务活着
            }
            catch { return false; }
        }

        /// <summary>NotifyIcon.Text 上限 63 字符，需截断</summary>
        private void SetTip(string text)
        {
            if (text.Length > 63) text = text.Substring(0, 63);
            _icon.Text = text;
        }

        private void SetIcon(Color color, int up)
        {
            try
            {
                var bmp = new Bitmap(32, 32);
                using (var g = Graphics.FromImage(bmp))
                {
                    g.SmoothingMode = SmoothingMode.AntiAlias;
                    g.Clear(Color.Transparent);

                    using (var brush = new SolidBrush(color))
                        g.FillEllipse(brush, 2, 2, 28, 28);

                    using (var pen = new Pen(Color.FromArgb(70, 0, 0, 0), 1.5f))
                        g.DrawEllipse(pen, 2, 2, 28, 28);

                    // 画出 "S" 字母（Sign）
                    using (var f = new Font("Arial", 15, FontStyle.Bold, GraphicsUnit.Pixel))
                    using (var tb = new SolidBrush(Color.White))
                    {
                        var sf = new StringFormat
                        {
                            Alignment = StringAlignment.Center,
                            LineAlignment = StringAlignment.Center
                        };
                        g.DrawString("S", f, tb, new RectangleF(0, 0, 32, 32), sf);
                    }
                }

                IntPtr hIcon = bmp.GetHicon();
                _icon.Icon = Icon.FromHandle(hIcon);
            }
            catch { }
        }

        private void RestartService(string name)
        {
            try
            {
                var sc = new ServiceController(name);
                if (sc.Status == ServiceControllerStatus.Running)
                {
                    sc.Stop();
                    sc.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(20));
                }
                sc.Start();
                sc.WaitForStatus(ServiceControllerStatus.Running, TimeSpan.FromSeconds(20));
            }
            catch { }
            Thread.Sleep(800);
            Refresh();
        }

        private void OpenUrl(string url)
        {
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { }
        }

        private void Quit()
        {
            _timer.Stop();
            _icon.Visible = false;
            _icon.Dispose();
            Application.Exit();
        }
    }
}
