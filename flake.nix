{
  description = "Agentic-first issue tracker";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  };

  outputs = { self, nixpkgs }:
    let
      version = "0.23.0";

      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
      forAllSystems = nixpkgs.lib.genAttrs systems;
    in
    {
      packages = forAllSystems (system:
        let
          pkgs = nixpkgs.legacyPackages.${system};

          frontend = pkgs.stdenv.mkDerivation (finalAttrs: {
            pname = "lif-frontend";
            inherit version;

            src = ./frontend-next;

            pnpmDeps = (pkgs.fetchPnpmDeps.override { pnpm = pkgs.pnpm_10; }) {
              inherit (finalAttrs) pname version src;
              fetcherVersion = 4;
              hash = "sha256-Uw37SZElU+lTiTQjRrigY7sOO3//zaMMkPw9dU3XL6w=";
            };

            nativeBuildInputs = [
              pkgs.nodejs
              pkgs.pnpm_10
              (pkgs.pnpmConfigHook.override { pnpm = pkgs.pnpm_10; })
            ];

            buildPhase = ''
              runHook preBuild
              pnpm build
              runHook postBuild
            '';

            installPhase = ''
              runHook preInstall
              for file in index.html licences.txt; do
                [ -s "dist/$file" ] || { echo "the web UI build lacks $file" >&2; exit 1; }
              done
              cp -r dist $out
              runHook postInstall
            '';
          });
        in
        {
          default = pkgs.buildGoModule {
            pname = "lif";
            inherit version;

            src = ./.;

            vendorHash = "sha256-jypDGMJ8AIuQBjy0u3FDjlpi2d7VKzDRaMlGJHkN04g=";

            preBuild = ''
              rm -rf internal/web/dist
              mkdir -p internal/web/dist
              cp -r ${frontend}/. internal/web/dist/
              touch internal/web/dist/.gitkeep
            '';

            subPackages = [ "cmd/lif" "cmd/lif-serve" ];

            # Keeps the whole modules: `go mod vendor` drops notice files such as THIRD-PARTY-NOTICES.
            proxyVendor = true;

            # As in the release (.goreleaser.yaml), and as scripts/go-licences.sh lists the modules.
            env.CGO_ENABLED = 0;

            # The licence texts of the Go modules in the binaries (the release checks them against the allowed list).
            postInstall = ''
              tar -xzf ${pkgs.go.src} go/LICENSE go/PATENTS
              GO_LICENCE_DIR=go TARGETS="$(go env GOOS)/$(go env GOARCH)" bash scripts/go-licences.sh save third_party_licences
              mkdir -p $out/share/doc/lif
              cp -r third_party_licences/* $out/share/doc/lif/third_party_licences
              cp LICENSE $out/share/doc/lif/
            '';

            ldflags = [
              "-s"
              "-w"
              "-X github.com/rierek/lif/internal/version.Version=${version}"
              "-X github.com/rierek/lif/internal/version.Commit=${self.shortRev or "unknown"}"
              "-X github.com/rierek/lif/internal/version.Date=1970-01-01T00:00:00Z"
            ];

            meta = {
              description = "Agentic-first issue tracker";
              homepage = "https://github.com/rierek/lif";
              license = pkgs.lib.licenses.asl20;
              maintainers = [ ];
              mainProgram = "lif";
            };
          };

          inherit frontend;

          lif = self.packages.${system}.default;
        }
      );

      apps = forAllSystems (system: {
        default = self.apps.${system}.lif;

        lif = {
          type = "app";
          program = "${self.packages.${system}.default}/bin/lif";
        };

        lif-serve = {
          type = "app";
          program = "${self.packages.${system}.default}/bin/lif-serve";
        };
      });

      devShells = forAllSystems (system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
        in
        {
          default = pkgs.mkShell {
            buildInputs = with pkgs; [
              go
              gopls
              gotools
              go-tools
              nodejs
              pnpm_10
              just
              mise
            ];

            shellHook = ''
              echo "lif development environment"
              echo "Go version: $(go version)"
              echo "Node version: $(node --version)"
            '';
          };
        }
      );
    };
}
